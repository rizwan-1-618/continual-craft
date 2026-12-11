import { sendBenchmarkEvent } from './benchmark-protocol.ts'

const instructions = `You are a self-directed player in ordinary Minecraft Survival.
Choose a small project based on what you can currently do and what you have already accomplished.
Early projects can include exploring for wood, crafting a wooden tool, or setting up a small supply chest.
Pay attention to hunger, health, and hostile mobs. Find food if supplies are low and move away from nearby hostiles.
Use the current goal across several steps when it still makes sense. Change it when it is done or blocked.
When resuming after an interruption, continue the saved project using the verified progress and current observations. Repair only what is missing, and consider any verified repair already learned.
When fulfilling a player request, collect or craft the requested item instead of pursuing a personal project.
If the context contains a project objective, keep working on that objective. Use the supply chest count to decide how many more items to make. Inspect the chest again if its contents are unknown.
Pick exactly one available action. Prefer useful progress and vary direction or approach after a failure.
Report a short goal describing the work, without claiming the action has already succeeded.`

type Choice = { id: string; description: string }
type Plan = { goal: string; action: string }
export type HelpRequest = { kind: 'deliver' | 'unsupported'; item: string; quantity: number }

export async function chooseAction(
  apiKey: string,
  model: string,
  context: object,
  choices: Choice[],
  signal: AbortSignal,
): Promise<Plan> {
  const plan = await requestDecision<Plan>(apiKey, model, instructions, { context, choices }, 'minecraft_action', {
    goal: { type: 'string' },
    action: { type: 'string', enum: choices.map(({ id }) => id) },
  }, signal)
  if (typeof plan.goal !== 'string' || !choices.some(({ id }) => id === plan.action)) {
    throw new Error('OpenAI returned an invalid gameplay decision')
  }

  const goal = plan.goal.trim().replace(/\s+/g, ' ').slice(0, 100)
  if (!goal) throw new Error('OpenAI returned an empty gameplay goal')
  return { goal, action: plan.action }
}

export async function interpretHelp(apiKey: string, model: string, message: string, signal: AbortSignal) {
  const request = await requestDecision<HelpRequest>(apiKey, model, `Interpret a Minecraft player's request.
Use deliver for requests to bring, give, collect, gather, or craft items for the player. Use unsupported for everything else.
For deliver, return the exact Minecraft Java item ID in snake_case without minecraft:, or logs, planks, or food when no type is specified.
Return the requested positive integer quantity. Use 1 when the player does not give a number.
For unsupported use an empty item and zero quantity.`, { message }, 'minecraft_help', {
    kind: { type: 'string', enum: ['deliver', 'unsupported'] },
    item: { type: 'string' },
    quantity: { type: 'integer' },
  }, signal)
  if (request.kind !== 'deliver') return null
  if (typeof request.item !== 'string' || !/^[a-z0-9_]+$/.test(request.item) ||
      !Number.isSafeInteger(request.quantity) || request.quantity < 1 || request.quantity > 64) {
    throw new Error('Ask for an item and a quantity from 1 to 64')
  }
  return request
}

async function requestDecision<T>(
  apiKey: string,
  model: string,
  instructions: string,
  input: object,
  name: string,
  properties: Record<string, object>,
  signal: AbortSignal,
  retryMalformed = true,
): Promise<T> {
  const timeout = AbortSignal.timeout(12_000)
  sendBenchmarkEvent({ type: 'model_call' })
  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.any([signal, timeout]),
    body: JSON.stringify({
      model,
      instructions,
      input: JSON.stringify(input),
      store: false,
      reasoning: { effort: 'none' },
      max_output_tokens: 250,
      text: {
        format: {
          type: 'json_schema',
          name,
          strict: true,
          schema: {
            type: 'object',
            properties,
            required: Object.keys(properties),
            additionalProperties: false,
          },
        },
      },
    }),
  }).catch(() => {
    signal.throwIfAborted()
    throw new Error(timeout.aborted ? 'OpenAI request timed out' : 'Could not connect to OpenAI')
  })

  if (!response.ok) throw new Error(`OpenAI returned HTTP ${response.status}`)

  try {
    const body = await response.json()
    const content = body.output?.flatMap((item: { content?: unknown[] }) => item.content ?? [])
    const output = content?.find((item: { type: string }) => item.type === 'output_text')
    if (!output?.text) throw new Error('OpenAI returned no decision')
    return JSON.parse(output.text) as T
  } catch (error) {
    signal.throwIfAborted()
    if (!(error instanceof SyntaxError)) throw error
    if (!retryMalformed) throw new Error('OpenAI returned an unreadable decision twice')
    return requestDecision<T>(apiKey, model, instructions, input, name, properties, signal, false)
  }
}
