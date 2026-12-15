// Imported by an isolated test process before src/bot.ts. Replace the two
// boundaries that can connect to Minecraft or change the game world.
import { EventEmitter } from 'node:events'
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'mineflayer' || specifier === './gameplay.ts' || specifier === 'mineflayer-pathfinder') {
      return { url: import.meta.url, shortCircuit: true }
    }
    return next(specifier, context)
  },
})

const bot = Object.assign(new EventEmitter(), {
  username: 'AgentTestBot', health: 20, game: { gameMode: 'survival' },
  registry: { itemsByName: { oak_log: {} } },
  loadPlugin() {}, waitForChunksToLoad() {}, chat() {}, stopDigging() {},
})
export default {
  createBot() {
    setImmediate(() => bot.emit('spawn'))
    process.on('message', message => {
      if (message === 'ask') bot.emit('chat', process.env.BOT_OWNER, 'bot bring me one oak log')
    })
    return bot
  },
}

export function createGameplay() {
  let berries = 2
  let logs = 0
  function trainingObservation(item?: string) {
    return { inventory: { sweet_berries: berries, oak_log: logs }, health: 20, hunger: 20, stocked: item ? 2 - berries : null }
  }
  return {
    trainingObservation, configureMovement() {}, trackStockChest() {}, stopMovement() {}, meal() {},
    checkpoint: () => ({}), forgetStock() {}, recheck: () => ({ returned: true }),
    availableItemCount: (item: string) => item === 'oak_log' ? logs : berries,
    observe(stock?: { item: string }) {
      const id = stock ? 'store_sweet_berries' : 'gather_log_1'
      return {
        state: { ...trainingObservation(stock?.item), nearbyHostiles: [], supplyChest: 'visible' },
        actions: [{ id, description: id, run() {
          if (stock) berries--
          else logs++
          return 'ok'
        } }],
      }
    },
    deliver() { logs--; return 1 },
  }
}
