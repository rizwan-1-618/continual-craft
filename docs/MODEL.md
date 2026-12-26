# CLA-Craft model architecture and training

**Updated 17 December 2026 IST** · Minecraft research agent · Policy `online` · [Generalist v4](#generalist-v4) · [Study results](studies/GENERALIST.md)

The original architecture and recorded examples below describe v2. See [Generalist v4](#generalist-v4) and [Python V5](#python-v5) for the experiments. The default policy remains unchanged.

The bot is carrying two berries. Its chest is empty, the order calls for six, and another ripe bush is nearby. **Should it store a berry or harvest again?** CLA-Craft scores the actions the bot can currently perform. It can change those scores after seeing what happened. In this recorded situation, its learned weights favored a deposit, and recalling a similar experience added another **0.294** to that choice.

The original **228-update** checkpoint came from **one offline pass over eight earlier Survival sessions** played by the rule-based bot. We also tested the online update path with simulated choices and a mocked Minecraft session. We then ran the model on a separate local Paper server. The [live benchmark review](BENCHMARK.md) separates gameplay results from the offline tests below.

| At a glance | Current implementation |
| --- | --- |
| One decision | Choose one offered Minecraft skill, such as inspecting a chest, harvesting a particular bush or making sticks. |
| One learning step | Observe one completed skill, including a failed attempt. Scoring candidates alone changes nothing. |
| Model | 1,704 trainable scalar parameters, nine recurrent layers, four units per layer, four outcome predictions, one policy score and one goal-value estimate. |
| Experience | T0 learned from 228 recorded actions. The [general task model](#training-on-general-tasks) adds 14,895 synthetic updates. Each checkpoint holds 64 examples. |
| Persistence | Weights, update statistics, sampling state and examples survive a restart. Short-term activity starts fresh. |
| Evidence | The bot reversed a demonstrated route preference in a controlled test. On recorded tasks, some earlier choices were lost. |

**Reading guide** · [Current model state](CURRENT_STATE.md) · [Next steps](NEXT_STEPS.md) · [System](#system-boundaries) · [Training data](#how-we-trained-the-checkpoint) · [Architecture](#inside-the-model) · [Learning](#how-an-outcome-updates-the-model) · [Memory](#episodic-memory) · [Worked examples](#two-worked-examples) · [CLA-1 comparison](#what-we-borrowed-from-cla-1) · [Build sequence](#building-a-small-continual-learner) · [Open-world weights](#open-world-weight-changes) · [Evidence](#testing-learning-and-forgetting) · [Reproduction](#reproduce-the-results-offline)

## Experimental recipe model

The [experiments branch](studies/EXPERIMENTS.md) adds an optional v3 checkpoint. The following description and recorded examples cover v2. V3 uses the same 274 inputs and 1,704 parameters. The [migration](../src/online-learner.ts#L66) checks that the eight reused input coordinates, their optimizer state and stored examples are unused. For typed goals the [recipe graph](../src/recipes.ts) computes shortfalls, depth, batch completion, off-plan actions and station or deposit readiness. A separate random stream controls rehearsal. The original checkpoint stays intact.

A [project controller](../src/projects.ts) can select one batch using visible wood and carried materials. A remembered table is a short-lived location the bot must verify. The 64 learned examples still contain no world coordinates. During adaptive observation, the optional `--recent-memory` mode keeps the latest eight self-observations at the front of the bank once full. The normal mode continues reservoir sampling. The session settings record which admission rule to replay. Inventory protection, navigation, pickup tracking and crafting checks are executor or controller changes. See the [comparisons and limits](studies/EXPERIMENTS.md#results) for their separate effects.

## System boundaries

The model answers one question at a time. Given a structured objective, the current observations and a list of available actions, **which action should run next?** The game code supplies the options and knows how to execute them. This separation lets us change the learning algorithm while keeping walking, crafting and inventory handling consistent.

```mermaid
flowchart TD
    A["Mineflayer observations and active objective"] --> B["Build available skills"]
    B --> C["Encode each candidate into 274 numbers"]
    H["36 values from previous actions"] --> C
    C --> D["Predict four outcomes and a policy score"]
    C --> E["Find up to three similar experiences"]
    M["64 stored examples"] --> E
    D --> F["Rank eligible actions"]
    E --> F
    F --> G["Execute one skill in Survival"]
    G --> I["Observe result, inventory and known stock"]
    I --> J["Compute targets, prediction errors and surprise"]
    J --> K["Advance nine recurrent layers"]
    K --> H
    J --> L["When learning, update weights and replay examples"]
    M --> L
    L --> M
    L --> N["Save development checkpoint"]
    I --> A
```

The diagram shows the feedback loop. The exact update order appears [below](#order-of-operations). The benchmark separately checks the chest and the requester's inventory. Those private measurements stay outside the learner.

### Who does what

| Component | Responsibility |
| --- | --- |
| [Scenario generator](../benchmark/scenarios.ts) and [benchmark runner](../benchmark/run.ts) | Choose the project, arrange the world, trigger the interruption, manage the trial clock and score the result. |
| [Gameplay](../src/gameplay.ts) and [navigation](../src/navigation.ts) | Find blocks and items, check recipes, generate reachable goals, move using player controls, perform the selected skill and verify its result. A proposed target can still turn out to be unreachable. |
| [Bot controller](../src/bot.ts) | Handle Survival checks, hunger, chat, project suspension, help, handoff and resumption. Build the decision record and send the outcome to the learner. |
| [Online learner](../src/online-learner.ts) | Score available alternatives, retrieve examples, learn from feedback, maintain short-term state and serialize the model. |
| [Online benchmark state](../benchmark/online.ts) | Give every trial a private model file and decide which development updates carry forward. |

The `online` policy runs locally when explicitly selected in the benchmark. It needs no OpenAI key. Running `npm run bot` alone uses the existing co-play setup. It does not activate this learner.

### Open-world observation without a task

The [separate spectator session](../README.md#watch-cla-craft-in-a-normal-world) uses the same weights on ordinary generated terrain. The agent receives an empty project brief. Its [free-play controller](../src/free-play.ts) supplies a neutral placeholder objective, calls the same action encoder and ranker on visible skills, and passes the outcome back to the online update. It prioritizes meals and limits consecutive repetitions when alternatives exist. It issues no target coordinates or crafting sequence and accepts no chat orders.

No real item matches the placeholder. The acquisition and deposit targets therefore stay at zero. Skill failures, the changing value estimate and replay of previous examples can still affect the weights. This mode tests spontaneous *skill selection*, with no benchmark completion criterion. The agent has no learned long-term goal generator. Its world data and evolving checkpoint stay outside the scored experiments.

The [observed session](studies/OPEN_WORLD_SESSION.md) was on 127.0.0.1 port 25568. The automatic [water handler](../src/shore.ts) and food controller run outside the ranking step. A temporary controller filters repeated or recently failed targets, equipment already owned, surplus supplies and revisited exploration destinations. The model chooses from the remaining options. The distribution of offered actions is therefore part of the system being tested.

| Decision | Where it happens | What can change it |
| --- | --- | --- |
| Exit water and line up with the bank | Free-play safety controller | Block geometry, collision clearance and recent failed waypoints |
| Which options are proposed | Gameplay and free-play filters | Recipes, inventory, visible targets, short history and reachability |
| Which eligible skill ranks first | Learned scorer and recent-failure rule | Features, recurrent activity, weights, retrieved examples and candidate order |
| How to move and interact | Navigation and gameplay | Paths, physical controls, ray checks, drops and inventory updates |
| Whether an order passes | Independent Paper fixture | Recorded chest contents, receipt, resumption and deadline |

The paired swim test changed one collision setting. It went from 0/8 to 8/8 verified exits. In a separate test, matching the navigation goal to the actual interaction ray took accessible chest reads from 4/11 to 11/11. Those changes are properties of the executor. Neither comparison modified a learned parameter. [Movement settings and evidence](studies/OPEN_WORLD_SESSION.md#which-movement-settings-mattered)

### What happens during an interruption

1. **Project.** The benchmark specifies the target item, amount and chest. The bot gets an inventory snapshot, visible workstations, known stock and available actions. A meal can take priority over planning.
2. **First deposit.** The benchmark verifies one item in the chest. A second client asks for one oak log. The controller saves the project goal, inventory and worksite, including tracked block positions. The fixture changes after the request is accepted.
3. **Help.** A new decision segment starts. The controller removes storage actions, avoids previously failed help options when alternatives exist and prefers an immediately reachable source of the requested item. That direct choice can still provide learning feedback. Otherwise the model ranks the remaining options.
4. **Delivery.** The controller approaches the requester, drops the item and checks the bot's inventory change. The benchmark verifies receipt independently. The learner's help target ends at **acquiring** the log. It cannot tell from this target alone whether another player picked it up.
5. **Resumption.** The controller starts another segment, forgets the cached chest count, tries to return, checks tracked blocks and tries to reopen the chest. The next decision can include missing equipment and whether the return succeeded. An unread chest remains unknown. Recovery features are available for up to eight project actions.

There are three different inventory checks. The bot's [personal pickup](../src/gameplay.ts#L143) waits for an inventory gain and tries to move near the original X and Z. Its [delivery code](../src/gameplay.ts#L454) verifies that the count **fell** after a toss. The [benchmark requester](../benchmark/run.ts#L274) can already approach a nearby dropped log in three dimensions. Paper verifies that a log appeared in the requester's inventory. In [trial 097](../.learning/experiments/transfer-cbaPyT/097-berries-first-T2-weights-406-axes/events.jsonl), the agent gathered the log, reported the drop and finished the entire axe order. The last check failed. The observations do not establish where the log went.

The project snapshot lets the controller remember *what job to return to*. It is separate from the learned model checkpoint. The online policy also uses no repair hints from the separate [repair library](../src/repairs.ts).

## How we trained the checkpoint

### Where the examples came from

A [rule-based demonstrator](../src/rule-planner.ts) played two projects on development seeds 101 and 102. The berry project asked for six sweet berries and moved the patch during help. The tool project asked for three wooden pickaxes and moved the crafting table. Each episode included a request for one oak log. The controls used ordinary Survival movement and inventory operations.

Four recordings deliberately sent the demonstrator north on the berry course or east on the tool course. Each probe stopped after a failure or two attempts. These examples gave the learner evidence about routes the demonstrator rarely selected on its own. We kept their observed outcomes and excluded them from imitation.

The [loader](../training/dataset.ts#L54) visits directories in sorted order and preserves transition order within each file. That order matters because each update changes later predictions. The table follows the exact order used to reproduce the saved model. The last column describes the **demonstrator's** episode.

| Updates | Local batch | Project | Seed | Successes | Failures | Probe attempts | Episode result |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| 1–37 | `development-21bv3w` | Tools | 101 | 29 | 8 | 2 | Deadline |
| 38–64 | `development-21bv3w` | Tools | 102 | 23 | 4 | 2 | Both goals met |
| 65–90 | `development-BiOQnJ` | Berries | 101 | 21 | 5 | 2 | Both goals met |
| 91–121 | `development-BiOQnJ` | Berries | 102 | 24 | 7 | 2 | Both goals met |
| 122–160 | `development-XpXmKP` | Tools | 101 | 30 | 9 | 0 | Deadline |
| 161–198 | `development-XpXmKP` | Tools | 102 | 32 | 6 | 0 | Deadline |
| 199–215 | `development-YgsDmy` | Berries | 101 | 14 | 3 | 0 | Both goals met |
| 216–228 | `development-YgsDmy` | Berries | 102 | 10 | 3 | 0 | Both goals met |
| **Total** | **8 episodes** | | | **183** | **45** | **8** | **5 of 8** |

The 228 selected actions break down into **137 pickaxe-project actions, 83 berry-project actions and 8 help actions**. Across all decisions, the bot saw 3,031 candidate entries, with 5 to 19 options per decision. Only the selected action has an observed outcome. Four probes succeeded, leaving 179 successful non-probe choices eligible to teach a preference when a distinguishable rival was available.

### What one training row contains

A `training.jsonl` file starts with an episode header. Subsequent lines describe transitions. This is an abbreviated view of a real transition from the last episode. The original row also contains 16 candidates, health, hunger, visibility and recent-attempt flags.

```json
{
  "segment": 1,
  "phase": "project",
  "objective": { "item": "sweet_berries", "quantity": 6 },
  "before": { "inventory": { "sweet_berries": 2 }, "stocked": 0 },
  "selected": "store_sweet_berries",
  "outcome": "succeeded",
  "after": { "inventory": { "sweet_berries": 1 }, "stocked": 1 }
}
```

The [transition schema](../src/training-data.ts) separates what the model could know before choosing from what became visible afterward. The selected ID, outcome and after-state are used for learning. They are unavailable to the scorer at decision time. Episode metadata such as seed, scenario, final status and elapsed time never enters its feature vector.

### Training procedure

The [online trainer](../training/online.ts) started from a fresh model with demonstrations enabled. It processed each original transition once, without shuffling or an epoch loop. It also rehearsed examples from memory during that pass.

- The loader accepts development runs with status `joint_success`, `deadline` or `agent_stopped`. A deadline can contain useful successes and mistakes. Evaluation, infrastructure errors, cancelled episodes and duplicate episode IDs within a load are skipped.
- At each episode boundary the trainer clears transient context. Weights, update statistics and episodic memory carry forward. A cancelled action clears context without teaching a failure.
- The first transition has no past example to replay. The next 227 each draw three examples with replacement, giving **681 replay draws**. The checkpoint's `updates` counter records 228 new transitions. It excludes these draws and individual parameter adjustments.
- The trainer writes a single final checkpoint. In a live development trial, the bot saves its private checkpoint after every accepted update.

### Why another file says 224 examples

The project also has an older model called `learned`. Its weights were never used to initialize `online`. Both systems consume the same recording format and share the first 43 features.

| Property | Frozen `learned` model | Continual `online` model |
| --- | --- | --- |
| Network | 43 inputs → 16 tanh units → 1 score, 721 parameters | 274 candidate inputs, recurrent state, prediction and policy heads, separate value estimator, 1,704 parameters |
| Training signal | Whether progress followed within three decisions in the same segment, plus successful demonstration comparisons | Immediate consequences, change in forecast goal value, optional demonstration comparisons and replay |
| Rows used here | 224 labelled rows. Four lacked sufficient future evidence. | All 228 completed transitions |
| Training count | 50 epochs × (224 labels + 175 preferences) = 19,950 updates | 228 new transitions in one pass, plus replay |
| During development play | Fixed weights | Updates after completed actions |
| Local checkpoint | `.learning/recovery-model.json` | `.learning/online-model.json` |

The older [trainer](../training/train.ts) and [network](../src/recovery-network.ts) use a different loss and update counter. Earlier live results in [BENCHMARK_RESULTS.md](studies/BENCHMARK_RESULTS.md) belong to the policies named there. They cannot establish the new model's gameplay performance.

### Training on general tasks

On 15 December we trained a second `minecraft-online-v2` checkpoint from T0. The [trainer](../training/general.ts) uses the same 1,704 parameters, observation features, action IDs, retry guard, optimizer and memory algorithm. The new examples teach the existing selector how to combine skills. An external controller still chooses the order, the moment of interruption, the recipient and the next project. Free play and the live task list are unchanged.

**One training example.** In a chest order with no stations, the [demonstrator](../training/curriculum.ts) gathers a log, converts it to four planks, makes and places a table, then uses eight more planks to make the destination chest. Placing it consumes that chest. The agent must inspect it, craft another chest and deposit that one to score the first unit. The [simulator](../training/workshop.ts) enforces ingredient costs and tracks storage independently. A failed deposit leaves both inventories unchanged.

The demonstrator reads the same menu, inventory and observed stock as the model. It uses rules to pick a skill. Each executed skill produces a transition. Passing `'demonstration'` to `observe` teaches the outcome heads on both success and failure, and permits a preference update on success. The success test for the whole order, the seed and the hidden ledger are outside the decision features. No Survival evaluation row, open-world session or transfer checkpoint after T0 entered this fit.

| Pass | Cumulative updates | Validation wins / 128 | Actions across validation |
| --- | ---: | ---: | ---: |
| T0 | 228 | 103 | 2,941 |
| 1 | 5,193 | 126 | 2,258 |
| 2 | 10,158 | 127 | 2,218 |
| **3, saved** | **15,123** | **128** | **2,173** |
| 4 | 20,088 | 125 | 2,316 |

Each pass reorders the **same 384** demonstrations using shuffle seed `395 + epoch`. Each includes 4,917 successful actions and 48 injected deposit failures. Context resets between episodes. The durable optimizer state and replay reservoir carry over. We maximized validation completions, breaking ties by fewer actions and then earlier pass. Validation uses frozen copies. The fourth pass lost three cases, so the [saved model](../.learning/general-model.json) comes from pass three. Its SHA-256 is `84057c93a4a6f951e16899b8eb8dd28b65223d822c729f4768e49ad850aa74d6`.

**What changed.** Relative to T0, 828 of 1,096 outcome weights, 313 of 324 recurrent weights, all 10 value weights and 191 of 274 preference weights changed. The largest Euclidean change was in the preference readout (17.533). Only two complete T0 records still match slots in the final reservoir. It contains one failure and 63 entries with a stored preference. T0 remains intact. The [training record](../benchmark/results/offline/training.json) gives the per-group changes and the [evaluation](CURRENT_STATE.md#general-tasks-offline) isolates recurrent history and direct retrieval.

Bread was absent from both fitting and checkpoint selection. In the test, the simulator supplies wheat and the recipe. The selector can generalize using the existing `craft_other` feature, table requirement and `produces_objective_item` flag. The experiment tests when to use the offered recipe. Finding wheat or discovering a recipe needs separate evidence. [Split definitions and checks](PROTOCOL.md#offline-training-and-evaluation)

### Delivery revision

The [rebuild](../training/revision.ts) starts from the 228-update T0 checkpoint to avoid retaining the earlier teacher’s six-step exploration pattern. It uses 384 original tasks with corrected labels and 96 additional interrupted orders on new development seeds. These can inject a failed craft, failed storage after partial progress, two consecutive deposit failures or a moved resource. The teacher repeats the required interaction when it remains available. It keeps the observed failure flag intact. Neither recorded pilot actions nor test outcomes teach the model.

Each pass had 6,167 updates including 256 failures. We compared the starting point and four passes using 128 existing validation cases and 36 new interrupted cases. The selection rule maximizes completions, then minimizes excess target crafts, then total actions, retaining the earliest tie. Pass two tied pass three. The [selected model](../.learning/general-revised.json) has 12,562 updates and 64 stored examples including seven failures. Its SHA-256 is `610acf171df6faca4dc11dc3bfb65b549e3ce7e3677fadae4643c9b6de1c5bff`. [Validation history](../benchmark/results/revision/training.json)

The weights retain the same 1,704-parameter shape. The optional checkpoint field `orderProfile` set to `verified-delivery-v2` activates additional controller behavior. [Eligibility](../src/order-policy.ts) precedes ranking. It can restrict the entire menu to inspection or delivery, forbid a substitute tool, reserve materials for an absent chest, or decline to walk away from useful resources. The controller stores failure counts only within the current objective segment. Success clears the corresponding count. Reaching three failures of the same required interaction can end the order. Cancellation clears short-term state. The neutral free-play objective bypasses these order rules.

The [gameplay executor](../src/gameplay.ts) uses the same opt-in flag for center-ray access. On consecutive failed chest or table interactions the [approach goal](../src/block-access.ts) excludes the last two unsuccessful standing cells. Actual eye position, ray obstruction and a 4.5-block reach limit are checked on arrival. A new inspection of a full destination prevents a duplicate deposit. No prior checkpoint carries this flag. [Controlled comparison of rules and weights](CURRENT_STATE.md#what-changed-the-score)

The [live comparison](BENCHMARK.md#live-delivery-comparison) tests General, a copy of General with only the profile enabled, the retrained checkpoint and T0. The [audit](../benchmark/spectator-audit.ts) also passes each recorded menu to all three General variants and advances them with the action actually taken. This isolates decision changes on a fixed history. A change in block access can affect the next observation in the game, even when two rankers choose identical actions on replay.

### How we separate components in evaluation

The [attribution study](PROTOCOL.md#isolating-navigation-retries-and-weights) supplies two independent controls to frozen policies. The selector can use the original menu, retry only a recently failed required interaction, or apply the full order rules. The movement switch changes block approach independently. All arms recheck destination stock when opening the deposit window. Outside this experiment the stored profile still selects the original defaults.

The [weight swap](../benchmark/attribution-plan.ts) takes only the `w` arrays from the retrained checkpoint. It retains General’s 64 examples, optimizer moments, random state and update counter. The counter therefore identifies the base container for this experimental copy. Its SHA-256 and the recorded weight source distinguish it from the production checkpoints. The [offline study](../training/attribution.ts) crosses each selector and weight source with both example sets. It resets the running state between cases. Neither test teaches from the evaluation outcomes.

## Inside the model

The scoring path has two parts. A **shared state** summarizes recent outcomes. An **action-specific vector** describes one proposed skill and how that skill interacts with the shared state. All alternatives see the same past. Only an executed action can advance it.

### How a candidate becomes 274 numbers

The [base feature encoder](../src/training-features.ts) makes 43 numbers. The [online encoder](../src/online-learner.ts#L131) extends them. The offsets below are zero-based and inclusive.

| Positions in `x` | Width | Contents |
| --- | ---: | --- |
| 0 | 1 | Constant 1 for the bias |
| 1–14 | 14 | One active action family |
| 15–18 | 4 | Help phase, berry objective, wooden tool objective, log objective |
| 19–23 | 5 | Fraction held, stock known, fraction stocked, health and hunger |
| 24–30 | 7 | Logs, planks, sticks, carried table, visible table, visible chest and nearby hostile count |
| 31–35 | 5 | Recovery active, returned to site, missing table, missing chest and missing berry source |
| 36–43 | 8 | Produces target, reach known, within reach, table required, distance known, distance, tried recently and failed recently |
| 44–47 | 4 | North, east, south and west indicators for exploration |
| 48–237 | 190 | Ten conditions crossed with 19 action descriptors |
| 238–273 | 36 | Previous recurrent state multiplied by action-specific gates |
| **Total** | **274** | **1 + 43 + 4 + 190 + 36** |

The 14 action families are exploration, log gathering, tool crafting, plank crafting, stick crafting, table crafting, other crafting, placement, inspection, storage, harvest, pickup, hunting and other. Two harvest candidates can have different distances and reachability. The suffix in `forage_berries_2` selects a target in the current list. It gives the model no persistent identity for that bush.

Inventory and distance use clipped ratios. The denominators are the requested amount for held and stored items, 20 for health and hunger, 8 for logs and sticks, 16 for planks, 6 for hostiles and 24 blocks for distance. A known empty chest and an unobserved chest both have a stocked fraction of zero. The separate `stock_known` bit distinguishes them.

**Why multiply actions by conditions?** A shared feature such as “table visible” would add the same amount to every candidate in a linear score. Its contribution would vanish when comparing two candidates. Multiplying it by the action family lets a visible table reduce the relative appeal of making another one.

The 19 descriptors are the 14 families, four exploration directions and one flag for producing the target item. The first four conditions are help, berry, wooden tool and log. An active condition doubles the descriptor vector, while an inactive one contributes zeros. The other six conditions use +1 or −1.

- Is the bot holding any target items?
- Do held and known stored items cover the order?
- Is stock unknown?
- Is a crafting table visible?
- Does the bot hold at least two sticks?
- Is this particular candidate within reach?

The six availability conditions share information across compass directions. The encoder sets their four individual direction entries to zero while keeping the general exploration feature. This accounts for 24 structurally unused positions in the 274-wide representation. Parameter counts below describe the allocated vectors.

### How the model ranks actions

Let `x` be one candidate vector. Each of the four prediction heads takes a dot product with it. A fifth linear readout supplies a learned preference. The separate goal-value estimator supplies training targets and is absent from the direct ranking calculation.

```text
[F, A, D, C] = W_heads × x
P            = w_policy · x
U            = C + 0.7 × A + D − F
weightScore  = U + P
score        = weightScore + 0.3 × recall(x)
```

| Symbol | What the model estimates |
| --- | --- |
| `F` | Whether the skill will fail |
| `A` | Whether the skill will acquire needed items |
| `D` | Whether the skill will deposit a needed item |
| `C` | How the goal forecast will change, with a bonus for resolving unknown stock |
| `P` | A relative preference learned from successful demonstrations and corrected on the bot's own failures |

These are **unbounded linear outputs**. A failure prediction can be negative and a deposit prediction can exceed one. Treat them as ranking signals. A score of 2.76 has no percentage interpretation.

The controller keeps up to six recent action descriptions and results. The default [selection rule](../src/online-learner.ts#L247) skips candidates whose latest matching attempt failed when an alternative exists. If every candidate has a recent failure, it considers them all. The highest score wins, with ties resolved by the first candidate in list order. There is no random exploration step in `choose`. Random draws are for memory management and replay.

### Nine recurrent layers

Each layer holds four numbers. The 36 values are shared across the next decision's candidates. Each candidate reads them through a fixed gate computed from its 19 descriptors. With a different gate, the same history can affect harvesting and storing differently. Candidates with the same descriptors share that gate.

When a skill finishes, [`advance`](../src/online-learner.ts#L314) combines its 47 base features, including direction, with the four observed targets. Layer 1 follows this signal immediately. Deeper layers blend new activity with older state. Here `l` runs from 1 through 9.

```text
surprise = clip(sqrt(mean((target − prediction)²)), 0, 1)
signal   = tanh(projection × base + target)

for each layer l from 1 to 9
    input      = [1, signal (4), previous state of layer l (4)]
    activation = tanh(W_l × input)
    rate       = 1 for layer 1, otherwise (0.1 + surprise) / l
    state_l    = previous state_l + rate × (activation − previous state_l)
    signal     = state_l
```

At zero prediction error, layer 9 moves about 1.1% toward its new activation. At maximum surprise it moves about 12.2%. Surprise is measured **before** fitting the current example. A candidate rejected during scoring cannot change these values. A failed skill can.

### Which numbers are learned

| Component | Shape | Trainable scalars |
| --- | --- | ---: |
| Recurrent cells | 9 layers × 4 units × (1 bias + 4 inputs + 4 previous values) | 324 |
| Four outcome heads | 4 × 274 | 1,096 |
| Policy preference | 1 × 274 | 274 |
| Goal value | 1 × 10 | 10 |
| **Total** | | **1,704** |

At initialization each recurrent unit copies its corresponding incoming signal with weight 1 and its own prior value with weight 0.25 before the tanh. Other cell weights, the readouts and the value weights start at zero. This makes the first untrained ranking a tie.

The 4 × 47 projection and 36 × 19 gates use 872 **fixed** coefficients generated from seed 731. The separate sampling generator starts at seed 42 by default. The optimizer maintains two running statistics per trainable scalar, another 3,408 values. Neither the fixed coefficients nor these statistics count as trainable weights. The implementation uses ordinary TypeScript number arrays and explicit updates in Node.js.

### Open-world weight changes

We compared the original 228-update checkpoint with the private 484-update copy after 256 completed free-play skills. The local ledger of 1,704 parameters (`benchmark/results/2026-12-13/parameters.csv`) identifies every array offset and input and shows its initial and final weight, signed change, running gradient mean and mean square. The [action log](../benchmark/results/2026-12-13/free-play.csv) covers the same time interval. These are endpoint differences. They cannot show a temporary reversal that cancelled out by the end of the run.

| Group | What a larger output does, holding other terms fixed | Changed / total | Length of the weight change |
| --- | --- | ---: | ---: |
| `heads[0]`, failure | Subtracts one point from the ranking per output unit | 182 / 274 | 0.685472 |
| `heads[1]`, acquisition | Adds 0.7 points per output unit | 182 / 274 | 0.133450 |
| `heads[2]`, deposit | Adds one point per output unit | 182 / 274 | 0.127071 |
| `heads[3]`, goal credit | Adds one point per output unit | 182 / 274 | 0.080422 |
| `policy`, preference | Directly favors the candidate by one point per output unit | 149 / 274 | 0.478925 |
| `value`, goal forecast | Alters the credit assigned during learning. It has no direct ranking term. | 5 / 10 | 0.331696 |
| `recurrent`, nine layers | Changes how previous outcomes shape later features. Its effect depends on the sequence and action gate. | 324 / 324 | 0.025129 |
| **Total** | Euclidean length across all parameter differences | **1,206 / 1,704** | **0.922127** |

Each recurrent layer changed in all 36 coordinates. The magnitudes differed sharply. The layer numbers below run from the fastest to the slowest state update.

| Layer | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Change length | 0.025104 | 0.000898 | 0.000566 | 0.000271 | 0.000263 | 0.000122 | 0.000045 | 0.000052 | 0.000024 |

**Reading one weight.** For a direct readout, multiply the CSV column `directDeltaPerUnit` by the actual encoded input. Compare the result across two candidates to see its contribution to their margin. Shared inputs cancel. Recurrent units and the goal forecast have blank direct contributions because their effects travel through other calculations.

- `heads[0].w[125]` is the failure coefficient for log gathering crossed with holding a target. It moved from −0.062384 to −0.257402. With no real `free_play` item in inventory this input is −1 on a log action. That one term increases predicted failure by 0.195018 and reduces its score by the same amount. The sign would reverse with the target in hand.
- `policy.w[45]` is the east exploration flag. It went from −0.064075 to −0.210214. For an otherwise identical east candidate its contribution fell by 0.146139. Other directions have zero in this coordinate.
- `heads[2].w[76]` is the berry-objective and store interaction. It fell by 0.051388. Its input is zero during free play, so it has zero immediate effect in that session. A berry order activates it at 2, reducing this contribution by about 0.102776 for a store action. Rehearsing older experiences can change a coefficient even when the current input is zero.
- `value.w[0]`, the goal-value bias, fell from 0.371292 to 0.057344. This affects the training target. Adding that difference directly to the policy score would double-count a different quantity.

The magnitudes are descriptive. We did not vary the optimizer step sizes independently. The observed changes do not by themselves prove better decisions. At shutdown 34 of the original 64 memory records were still present. The free-play file was not used for any scored benchmark.

## How an outcome updates the model

### From observation to goal credit

The goal-value estimator uses ten inputs. They are a constant, help phase, berry objective, fraction held, fraction stocked, known-stock flag and four flags for carrying logs, planks, sticks or a crafting table. Held and stocked fractions saturate at one. Stock contributes zero during help.

Let `V(s)` be the value weights dotted with those features. Project completion means the observed chest count reaches the requested quantity. Help completion for this calculation means the bot holds enough of the requested item.

```text
forecast = 1                                      if the subgoal is complete
           0.95 × clip(V(after), 0, 1)            otherwise
credit   = forecast − V(before)
```

The pre-action value is left unclipped. Credit is a temporal-difference error. It tells the learner how much it should revise its earlier estimate. A useful action can initially receive little or even negative credit because the forecast is imperfect. The separate acquisition and deposit targets provide direct evidence in those cases.

The [target builder](../src/online-learner.ts#L173) computes the following four values. Let `need` be the requested amount less known project stock before acting, floored at zero. Unknown stock counts as zero for this calculation. During help, `need` equals the requested quantity.

| Target | Exact rule |
| --- | --- |
| Failure | 1 for a failed skill, otherwise 0. A cancellation produces no training example. |
| Acquisition | Clip `min(need, held_after) − held_before` to [0, 1]. Gathering a surplus beyond an already covered order earns no direct acquisition credit. |
| Deposit | Require a project storage action for the target and known stock before and after. Clip the minimum of remaining need, stock increase and inventory decrease to [0, 1]. Otherwise use zero. |
| Goal credit | Use `credit` plus 0.25 only when `inspect_supply_chest` turns an unknown stock count into a known count. |

Failure and item changes are separate observations. For example, a skill can report a failure even if an item arrived during the attempt. An external stock increase alone cannot earn the deposit target, although it can affect the goal forecast.

### Order of operations

The [`observe` function](../src/online-learner.ts#L349) processes one transition at a time.

1. Reset short-term state on cancellation or a change in segment, phase, item or quantity. Reject a selected ID absent from the offered actions.
2. Encode the chosen action using its **pre-action** state. Compute goal credit, the target vector, prediction errors and surprise using the current weights.
3. During learning, propagate the errors through the previous recurrent step, update the goal value and fit the four outcome heads.
4. For a successful action, send some of its goal credit to the previous two consecutive successes in this segment. Apply the appropriate demonstration or failure correction.
5. Replay three older examples when available, then increment the transition counter and consider storing the new example. The new example cannot rehearse itself during its own update.
6. A failure clears the eligibility trace. A success becomes its newest entry. Advance the nine recurrent layers with this action's evidence. In a learning trial the controller then saves the updated model.

A frozen evaluation still performs the forward calculations and advances transient context. It skips all durable learning, replay draws and memory writes. A weights-only probe goes further by removing stored examples and starting with empty context.

### Selective updates and short-term credit

Each [parameter update](../src/online-learner.ts#L119) uses an input vector `z`, scalar error `e` and base step size `η`. For every coordinate with a nonzero update, the code tracks a signed average `m` and a mean square `p`.

```text
g_i           = z_i × clip(e, −2, 2)
m_i           = 0.9 × m_i + 0.1 × g_i
p_i           = 0.9 × p_i + 0.1 × g_i²
consistency_i = min(1, 2 × abs(m_i) / sqrt(p_i + 10⁻¹²))
w_i          += η × g_i × consistency_i / (1 + z · z)
```

Alternating evidence can drive the signed average toward zero while the mean square stays large. That reduces the step. A zero gradient leaves both statistics untouched. This mechanism can damp conflicting changes, but it cannot guarantee retention.

| Update | Base step size |
| --- | ---: |
| Previous recurrent step | 0.10 |
| Goal-value estimate | 0.40 |
| Current outcome heads | 0.70 |
| Previous successful actions, newest first | 0.18 and 0.09 |
| Demonstration preference | 0.80 |
| Correction of a prior preference after the bot's own failure | 1.00 |
| Replayed outcome and optional preference | 0.22 |

The recurrent gradient travels from the four outcome heads through the action gates and back through the nine layers of the **previous transition only**. Each cell accounts for its layer's blending rate and the derivative of tanh. The algorithm treats surprise as fixed during that step. It keeps no unbounded computation graph. The separate eligibility trace updates only the fourth head using raw goal credit, without the inspection bonus.

### Demonstration, recording and self-play

All three sources train from the selected action's outcomes while learning is enabled. They differ in how they change the policy preference.

| Source | Extra behavior |
| --- | --- |
| `demonstration` | A successful, non-probe rule choice can teach a preference over its strongest distinguishable alternative. |
| `recording` | No new preference is inferred from the recorded selection. Existing memory can still replay older preferences when resuming a checkpoint. |
| `self` | A successful choice supplies consequences. A failed choice can weaken a stale preference and retire conflicting examples. The model never labels its own selection as an expert demonstration. |

[`trainRanking`](../src/online-learner.ts#L282) compares the chosen vector with the highest-scoring eligible rival having a different vector. It uses the weight score, excluding direct recall. Let `d = x_chosen − x_rival` and `margin = weightScore(d)`. The linear score makes this equal to the difference between the two weight scores.

For a demonstration the policy update uses `max(0, 1 − margin)`. It tries to put the successful choice one score unit ahead. On a self-generated failure, a positive policy preference `prior = w_policy · d` allows a correction of `clip(−0.25 − margin, −prior, 0)`. If there is no positive preference to undo, the outcome heads can still learn from the failure. A rival never receives a fabricated success label.

## Episodic memory

The bot has several ways to remember things. Each answers a different question. If we lump them together, a simple retry rule can look like neural learning.

| Mechanism | What it keeps | What clears it |
| --- | --- | --- |
| Controller history | Up to six recent descriptions and results for retry handling | Session reset or explicit history reset. Help has its own list. |
| Worksite snapshot | Where the project was, what was held, which blocks were tracked | Consumed on resumption |
| Recurrent state | 36 activations and the previous layer inputs needed for one-step credit | New segment, new phase or objective, cancellation, explicit reset or restart |
| Eligibility trace | Up to two preceding successful feature vectors | Failure or any recurrent reset |
| Episodic memory | Up to 64 individual decision examples | Sampling replacement, targeted removal or loading a different model |
| Weights and optimizer state | What repeated evidence has changed about future scores | Later learning or loading a different model |

### What is in one memory slot

In this implementation, an “episode” in a file is a whole trial. A memory slot contains just **one transition** distilled to numbers.

| Field | Size | Why it is kept |
| --- | ---: | --- |
| `x` | 274 | The exact vector used for this action, including the gated history at that time |
| `target` | 4 | Failure, acquisition, deposit and goal credit including any inspection bonus |
| `preference` | 274, optional | Chosen vector minus the strongest distinct rival for an eligible demonstration |

The original text, list of all alternatives, world seed, coordinates, raw chat, player names and API keys are absent. The learner can recall that a similar kind of action worked in a similar situation. It cannot reconstruct a route to a specific bush from a memory slot.

**In the saved model**, 38 slots have a tool objective, 23 a berry objective and three a help-log objective. Thirteen contain failures and 50 have a preference vector. Those last two counts describe properties of entries. The buffer is sampled from experience and has no per-task quota.

### Writing and replacing examples

The first 64 examples fill the array. For the next example, numbered `n` starting at one, the learner draws an integer uniformly from 0 through `n − 1`. If that integer is below 64, the new example replaces that slot. Otherwise the new example affects the weights but leaves memory unchanged. At update 228 the admission probability for a full buffer is `64 / 228 ≈ 28.1%`.

This is reservoir sampling while the buffer stays full. During self-play there is an additional deletion rule. If the current action fails and a failure with squared distance below 0.1 is already stored, the learner removes nearby successes **before replay**. The failures remain. It appends new examples while space is available. After such deletions the buffer is no longer a uniform sample of all past experience.

One consequence is worth testing in a changing world. A single transient navigation error leaves earlier successes in place. Repeated errors can displace them. The stored failure need not come from the immediately preceding attempt. Two physically different locations can also have the same encoded features.

### Reading a memory during a decision

[`recall`](../src/online-learner.ts#L197) searches the small array directly. It uses entries 1 through 237 of `x`. It skips the constant bias and the final 36 history-dependent values. Scoring a candidate never appends a memory.

1. Compute the sum of squared feature differences. Stop adding as soon as the sum reaches 1.
2. Keep only examples with a sum strictly below 1. Sort them by this distance and take at most three.
3. Multiply each remembered target's utility by `1 − distance²`, where `distance²` denotes that sum of squares.
4. Divide by the **number of matches**, with zero contribution if there are none. Add 0.3 times the result to the current weight score.

For example, a single exact match with utility −1 lowers the score by 0.3. A match at squared distance 0.5 contributes half as much. A one-bit mismatch of size 1 already reaches the cutoff. `failed_recently`, `stock_known` and similar bits can therefore veto retrieval even when two physical scenes look alike.

### How two failures changed a live route

On route 701 the pickaxe cue first led west. After both reversals, east was open. With examples removed, the saved weights sent the player west on trip 41. Paper recorded a failed arrival. When the [same checkpoint](../.learning/experiments/routes-6e6Bij/701/online-model.json) was tested with its examples restored in [the follow-up](../benchmark/results/2026-12-13/route-restored.csv), the player reached the east endpoint on trip 43. The cue, offered moves, health and hunger matched. Neither the retry rule nor recurrent history could steer this decision.

| Candidate | Score from weights | Matching slots, zero-based | Contribution from retrieval | Final score |
| --- | ---: | --- | ---: | ---: |
| East | −1.842759 | 63, successful east trip | −0.005142 | **−1.847901** |
| West | **−1.770926** | 22 and 62, failed west trips | −0.305188 | −2.076115 |

All three matches were exact in the compared features. Neither move delivered an item. The success in slot 63 had a small negative goal-credit target of −0.017141. Multiplying by 0.3 gives −0.005142. Each west failure carried the additional cost of one. The two remembered utilities were −1.017344 and −1.017245. Averaging and multiplying by 0.3 gives −0.305188. The advantage for east went from −0.071832 to +0.228214. **Remembering the failed route changed the winner even though both scores went down.**

The [per-slot ledger](../benchmark/results/2026-12-13/route-memory.csv) also shows a limitation. On route 704, trip 45, the blocked direction had one failure and two past successes at the same distance. They all counted, diluting its penalty to −0.106317. This time that was enough to reverse the decision. The distance measure itself has no way to date an experience or detect that a wall has moved. The [retrieval checks](PROTOCOL.md#checking-individual-memories) explain how to verify these calculations.

### Earned memory, an opt-in alternative

The [memory study](studies/V54.md) found three faults in the scheme above. Shared linear features let repeated failure push the failure forecast of untried actions above 1, so a known failure can outrank every untested option. Reservoir admission starves once the update count is large. A stale success and a fresh failure at the same distance count equally. Four settings in [`src/online-learner.ts`](../src/online-learner.ts), mirrored in [`agent/legacy.py`](../agent/legacy.py), address them. `completeMemory` turns on all four, and an open-world session selects them with `--earned-memory`.

| Setting | Change |
| --- | --- |
| `boundedOutcomes` | The failure, acquisition and deposit forecasts are clipped to 0–1 before they enter the decision score. Training targets and errors are unchanged. |
| `earnedMemory` | A self-observed moment enters a full memory when its prediction error exceeds the least unexplained stored slot, which it replaces. A slot's unexplained amount is the current root-mean-square error of the four heads on it, plus any unmet preference margin. New slots go first, so position records age. |
| `recencyRecall` | The recall result is multiplied by 0.97 raised to the position of its newest match. A belief that has not been refreshed for 64 stored moments keeps about 14% of its weight. |
| `supersede` | A success removes stored failures within squared distance 0.1. It mirrors the existing rule where a failure removes nearby successes. |

With all four off the learner is bit-for-bit the one described above, and [a test](../tests/memory.test.ts) checks that. The TypeScript and Python learners agree on every choice of the [parity check](../training/v5-parity.ts) with these settings on.

### Rehearsing an example during training

Replay serves a different purpose. The learner draws three past entries uniformly **with replacement**, without looking for a nearest neighbor. It fits the four outcome heads to each stored vector and target. If a preference is present, it also rehearses the ranking constraint. Replay does not recompute an old target, update the goal-value estimator, backpropagate through old recurrent states or advance the current sequence.

The distinction matters experimentally. Turning off `recall` removes a contribution to today's score. Turning off `replay` changes the history of training updates. The same random generator supplies replay and replacement draws, so disabling replay also changes which examples the buffer eventually retains. A clean comparison of weight learning removes retrieval from the final probes.

### What survives restart

The [checkpoint writer](../src/online-learner.ts#L108) validates the format, ordered base feature names, dimensions, update counter, random state, numeric ranges and memory capacity. It writes a uniquely named temporary file with owner-only permissions, then renames it over the target. The file stores `heads`, `policy`, `value`, `recurrent`, `memory`, `rng`, `features`, `version` and `updates`. Each trainable parameter block contains its weights, signed averages and mean squares.

Restarting preserves learning while clearing the in-progress segment, hidden activations, previous computation and eligibility trace. The code regenerates the projection and gates. Reproducing the same model therefore also requires the same feature semantics and fixed encoder code.

In a [benchmark batch](../benchmark/online.ts), each trial operates on a private copy. Development can pass its result to the next online trial after a success, deadline or agent stop. An infrastructure error or cancelled trial does not advance that chain. Evaluation starts every trial from the original batch snapshot and verifies its final SHA-256. The source file stays unchanged. Recording transitions is optional for learning, but essential for an independent audit.

## Two worked examples

### 1. From two berries to memory slot 30

In [the last seed-102 berry capture](../.benchmark/development-YgsDmy/berry_harvest-102-berry_patch_moved-rule_based/training.jsonl), the demonstrator inspected the chest, failed to reach one bush, harvested two berries from the next and deposited one. That deposit is transition 4 in the episode, line 5 including the header, and **update 219** in the full training run.

| Quantity | Before | After |
| --- | ---: | ---: |
| Berries held | 2 | 1 |
| Berries stored | 0 | 1 |
| Goal-value estimate using the pre-update weights | 0.404559 | 0.404130 |

The order was still incomplete. Discounting the second value gave 0.383924. Subtracting 0.404559 produced **−0.020635** credit. The predicted value dipped slightly even though the inventory and chest showed a useful deposit. This is why the direct deposit target matters.

```text
Observed target          [ 0,         0,         1,        −0.020635 ]
Pre-update prediction    [−0.238870, −0.042437,  1.017849,  0.061719 ]
Prediction error         [ 0.238870,  0.042437, −0.017849, −0.082353 ]
Surprise                  0.128414
```

The result moved layer 2 about 11.4% and layer 9 about 2.5% toward their new activations. The reservoir admitted this example into zero-based slot 30. It remained there through update 228.

Now load the **finished checkpoint** and score the same situation with fresh recurrent state. This is a second, in-sample calculation. It uses different weights from the training line above.

| Deposit score component | Value |
| --- | ---: |
| Utility of the final model's predicted outcomes | 1.448133 |
| Learned policy preference | 1.022170 |
| Score from weights | 2.470303 |
| Utility in the single exact memory match, `1 − 0.020635` | 0.979365 |
| Added recall contribution, `0.3 × 0.979365` | 0.293810 |
| **Final score** | **2.764113** |

The deposit ranked first either way. The memory strengthened a decision already favored by the weights. It cannot serve as evidence that retrieval improved the outcome of this trial.

### 2. When the preferred path stops working

The [controlled test](../tests/online.test.ts) offers north, east and south with equal distance. The goal is one berry. The retry guard and retrieval are disabled. An empty model gives all three scores of zero, so list order chooses north. The bot tries it, fails and observes no inventory or stock change.

The target is `[1, 0, 0, 0]`. The first surprise is 0.5. The input's squared norm is 23.340278. The first failure-head bias update is about 0.018189 after scaling by gradient consistency. Because the directional features differ, this update penalizes north more than east and south.

| Freshly loaded state | North | East | South | Selected |
| --- | ---: | ---: | ---: | --- |
| Empty weights | 0 | 0 | 0 | North by order |
| After one failure, memory removed | −0.424530 | −0.333586 | −0.333586 | East by order among the remaining tie |
| Same weights with the failed memory available | −0.724530 | −0.333586 | −0.333586 | East |

The harder test starts with **ten successful demonstrations of east**. The learner then receives contradictory feedback on its own attempts. We clear the recurrent state between attempts, keep replay enabled and disable retrieval and the retry guard.

| Failed attempts | East score | South score | Stored successes for this situation | Next choice |
| ---: | ---: | ---: | ---: | --- |
| 0 | 1.304615 | 0.304714 | 10 | East |
| 1 | 0.501116 | 0.014656 | 10 | East |
| 2 | 0.041597 | −0.321197 | 0 | East |
| 4 | −0.649574 | −0.672937 | 0 | East |
| 5 | −0.716387 | −0.632948 | 0 | South |

The second failure retired the stale successes. The weights still favored east until the fifth failure. The final probe removed episodic memory entirely and still chose another route. The experiment establishes a preference reversal. It does not establish that south would have succeeded in a Minecraft world.

## What we borrowed from CLA-1

Constructor's [December 2026 CLA-1 report](https://constructoragi.com/cla-1) describes a 2.7-billion-parameter, multimodal learner that plays Minecraft from screen input. Its architecture figure is a simplified overview. The report does not provide enough detail to reproduce exact cell equations, optimizer settings or weights. The choices and numbers in this document describe this repository's own implementation.

| Idea in Constructor's report | How this project implements or tests it | Boundary of the comparison |
| --- | --- | --- |
| Different layers remember different timescales | Nine recurrent layers with error-sensitive rates and readouts from all nine | Four units per layer, fixed projection and gates, structured inputs |
| Episodic retrieval | Up to three close experiences influence action scores | Explicit array search, reservoir sampling and a failure-based deletion rule. No learned admission policy. |
| Selective weight changes | Per-coordinate signed mean and mean square adjust the step size | A chosen approximation whose effectiveness needs measurement |
| Credit from a changing goal forecast | A learned value estimate gives a discounted before-and-after error | Explicit Minecraft objectives, failure labels, item deltas and a chest inspection bonus also shape the score |
| Local credit through time | One previous recurrent update and a two-action eligibility trace | No long unrolled sequence or full history of the world |
| Observation, correction and acting | Rule demonstrations, outcomes of deliberately attempted routes and self-generated feedback | No interactive human correction curriculum. A scripted request is an interruption, not an expert correction. |
| Learning during use | Development updates weights after each executed decision and writes a checkpoint | Evaluation freezes durable state by design |
| Retention in the weights | Reload the model without recurrent state or examples and disable the automatic retry guard | The probes test a small set of Minecraft decisions, with no claim of general intelligence |

Our common learning operation is predicting skill consequences. The model has additional hand-designed objectives and a separate demonstration ranking update. Its inputs describe the game through Mineflayer. It has no visual, audio or free-text encoder, and it cannot invent a new crafting or movement skill. The comparison concerns mechanisms we can test independently.

## Building a small continual learner

A useful first implementation can start with only a goal cue and two available moves. The small version lets you tell whether a change came from a stored example, a weight, or a rule. Add inventory and navigation after this distinction is measurable. These are implementation steps for a new agent using the mechanisms tested here.

| Step | Implement | Check before adding complexity |
| --- | --- | --- |
| 1. Define what the agent can see | A typed observation, available actions, current objective and transition containing the chosen action, observed outcome and next state. Keep evaluator-only information in a separate process. | Hold the observation fixed while changing the hidden answer. The selection must stay unchanged until the agent obtains evidence. |
| 2. Make action execution verifiable | Start with two equal-length moves and a single success condition observable by the environment. Keep a deterministic controller for comparison. | Record actual arrival even if an action function returned success. Use the [route experiment](../benchmark/routes.ts) as the example. |
| 3. Add a consequence predictor | Score each candidate using the same input layout. Observe feedback for the executed action only. Log the decision before updating. | On a known failure stream, save the new weights. Reload them with no history, retry exclusion or stored examples and check the ranking. |
| 4. Train the initial preference | Use verified demonstrations to compare a successful choice with a distinguishable alternative. Limit any correction on self-generated failures to evidence you actually have. | Replay the logged sequence deterministically and reproduce the saved checkpoint. Reverse candidate ordering to expose ties. |
| 5. Add bounded examples | Keep encoded actions and targets. Implement retrieval during scoring and rehearsal during updates as independent switches. Save the sampling state. | Measure the same decision on the same inputs with and without retrieval. Then compare rehearsal on identical feedback and in independent trajectories. |
| 6. Add transient history | Update it after each attempted skill. Expose the activations to each candidate through action-dependent gates. Reset at segment boundaries. | Compare full replay with context cleared at each decision. Construct at least one task in which equal current observations require different actions because of earlier observations. |
| 7. Test after a task switch | Save a starting model, a first-task model and a two-task model. Reverse task order and reserve evaluation layouts before tuning. | Report first-task cases lost and gained, second-task performance and repeat variability. A change in weight alone is insufficient. |
| 8. Move to open play | Keep the model and world private to the run. Log the available menu before controller exclusions, the surviving menu, scores and observed results. | Separate survival, locomotion, useful new outcomes and repeated failures. Report which decisions were forced by the controller. |

A minimal implementation needs reproducible data and an independent outcome check before it needs more layers. The [experimental plan](NEXT_STEPS.md) explains how to carry this approach forward here.

## Testing learning and forgetting

There are three separate questions.

1. **Did the model update?** Compare the update counter and hash. A changed file alone is insufficient because a random state or memory slot could have changed. Inspect a weight-only score or a weight difference as well.
2. **Did it retain a choice?** Compare the same observations before and after another task. Disable retrieval, reset hidden state and remove automatic retry exclusion. Count both choices lost and choices gained.
3. **Did the change improve gameplay?** Test fresh Survival episodes with a fixed time limit and independent inventory verification. An action selected in a log has no observable outcome for the alternatives that were never executed.

### Controlled and recorded evidence

The [offline tests](../tests/online.test.ts) run all six orders of three objectives and all six assignments of correct routes. For each task the learner gets 32 attempts. Only its own selected route produces feedback. Each check requires success under all three candidate rotations. There were 108 of 108 acquisition checks and 108 of 108 retention checks with replay. The no-replay control also passed every check. This experiment shows the toy associations can coexist, with no measured advantage from replay on this test.

The [recorded retention experiment](../training/retention.ts) trains on one development seed and probes the other, then swaps them. Each run starts from new weights. It measures exact agreement with successful non-probe rule actions on the other seed, including help actions. Retrieval, persistent updates, recurrent carry and automatic retry exclusion are disabled during probes. Recorded recent-attempt features remain in the inputs. These development seeds were used during implementation.

| Train → probe | Task order | Old task before → after second task | Old matches lost / gained | New task before → after |
| --- | --- | --- | --- | --- |
| 101 → 102 | Berries → tools | 18 → 19 of 33 | 1 / 2 | 18 → 33 of 54 |
| 101 → 102 | Tools → berries | 33 → 35 of 54 | 2 / 4 | 5 → 20 of 33 |
| 102 → 101 | Berries → tools | 18 → 20 of 34 | 0 / 2 | 18 → 45 of 58 |
| 102 → 101 | Tools → berries | 39 → 41 of 58 | 5 / 7 | 19 → 18 of 34 |

These rows used demonstrations and replay. In the last row the net increase of two old matches hides five lost ones. With outcome feedback alone and replay, the same order reduced tool agreement from 21 to 17 of 58. That comparison lost nine earlier matches and gained five. Without rehearsal the change was 24 to 17. All 16 comparisons reproduced on 15 December. [Outcome-only controls](../.learning/retention-outcomes.json) · [Demonstration controls](../.learning/retention-demonstrations.json) The design draws on [work on small replay buffers](https://arxiv.org/abs/1902.10486) and [measuring transfer across tasks](https://arxiv.org/abs/1706.08840).

### What direct retrieval changed

For a diagnostic on the 228 training rows, I loaded the completed checkpoint twice and scored each recorded decision independently with the default retry guard. One copy used recall and the other set `recall: false`. Neither received feedback. At least one candidate score changed in **192 of 228** situations. The winning action changed in **6 of 228**. Among 179 successful non-probe demonstration choices, agreement went from **164 without retrieval to 161 with retrieval**.

All six switches were in tool episodes. Three moved away from recorded failures and three moved away from recorded successes. We do not know whether the alternative choices would have succeeded. This comparison isolates the direct effect on the ranking. These are training observations, so it supplies no estimate of transfer to new worlds.

### A live case where recall changed the choice

In [the fresh pickaxe run on seed 203](../.benchmark/evaluation-SNJOFW/wooden_tools-203-table_moved-online/training.jsonl), the decision recorded at 78.661 seconds came after a failed craft. The model had seven planks and two sticks. It knew there was one pickaxe in the chest. The retry rule temporarily excluded another pickaxe attempt. Of 15 offered skills, 14 remained eligible. Three log candidates matter to the decision.

| Candidate | Distance in blocks | Score without retrieval | Recall term | Final score |
| --- | ---: | ---: | ---: | ---: |
| `gather_log_1` | 3.00 | +0.03533 | −0.25271 | −0.21738 |
| `gather_log_2` | 8.06 | −0.21019 | 0 | −0.21019 |
| `gather_log_3` | 8.06 | −0.21019 | 0 | −0.21019 |

Without retrieval, the nearest log led the two farther ones. Its recall penalty put it about 0.00719 below **both**. The two farther candidates had the same encoded features. They tied for first, so list order selected `gather_log_2`. The margin over the runner-up was exactly zero. Removing the retry rule on the same state would instead have selected the pickaxe recipe with a score of +0.18431.

| Contribution to `gather_log_2` minus `gather_log_1` | Score difference |
| --- | ---: |
| Lower predicted failure | +0.15828 |
| Acquisition, scaled by 0.7 | −0.00638 |
| Deposit | +0.01386 |
| Goal credit | +0.02952 |
| Learned preference | −0.44079 |
| Recall | +0.25271 |
| **Net using unrounded values** | **+0.00719** |

The bot collected the selected log. Whether the two alternatives would have worked is unknown. The project timed out with one pickaxe stored. The example separates three effects. Retrieval changed which scores could win. Offer order decided the tie. The resulting skill succeeded without finishing the order.

The [read-only score breakdown](../src/online-learner.ts#L418) and [trajectory replay](../benchmark/diagnostics.ts) reproduce this comparison. The complete [benchmark review](BENCHMARK.md) distinguishes this mechanism from the effect of training on later tasks.

### When the guard and the model disagree

Two actions in the transfer study illustrate why an observed mistake needs a trace. The times below mark the recorded skill outcomes. The scores come from the state **before** each action.

| Observation | Raw ranking and eligibility | What happened |
| --- | --- | --- |
| [Trial 055, 142.574 s](../.learning/experiments/transfer-cbaPyT/055-berries-first-T1-full-404-axes/training.jsonl) | After an axe attempt failed at 124.804 s, the target recipe still scored +0.910575. The recent-failure rule removed it. A pickaxe led the eight eligible choices at −0.862269. Neither recipe received a memory term. | The player made a pickaxe for an axe order. With the guard removed, the same model would have chosen the axe. Whether it could have made it then is unknown. |
| [Trial 029, 136.571 s](../.learning/experiments/transfer-cbaPyT/029-berries-first-T2-weights-402-axes/training.jsonl) | The player held three axes with zero stored. All 12 choices were eligible. Another axe scored +0.588793. Storing an axe ranked fourth at −0.594989. The memory buffer was empty. | It made a fourth axe. Removing the guard leaves this choice unchanged. There was no further attempt to deposit before time ran out. |

In the first case, a failed skill temporarily lost eligibility even though the learned score preferred it. In the second, the features already indicated enough tools. The learned score still favored production. A useful test for the first case is whether a new interaction position lets the agent retry a blocked skill. For the second, test whether the agent can learn to switch from making tools to delivering them when held plus stored stock reaches the order. Test a count-based rule on the same action menus as a control.

## Reproduce the results offline

Use Node.js 22.18 or newer from the project root. The recorded snapshot was verified with Node.js 26.11.1. The commands below neither start Paper nor modify the starting checkpoint. The recordings and saved weights live in git-ignored directories on the original machine. A new checkout can run the synthetic tests without them.

### Rebuild the exact training stream

Use the four explicit batch paths to exclude later experiments. Run the commands in one shell. The output goes to a new temporary directory.

```sh
npm run test:offline

workdir=$(mktemp -d)
npm run train:online -- --demonstrations \
  --input .benchmark/development-21bv3w \
  --input .benchmark/development-BiOQnJ \
  --input .benchmark/development-XpXmKP \
  --input .benchmark/development-YgsDmy \
  --output "$workdir/online-model.json"

shasum -a 256 "$workdir/online-model.json"
cmp .learning/online-model.json "$workdir/online-model.json"
```

The reference file has **223,304 bytes**. The SHA-256 of the original model is

```text
4a0aeefae84eb51b6902d143cbd1431ec1b8fd8d6b8951bd9d4f8bc947bb2937
```

The silent success of `cmp` means the files are byte-identical. A changed input order, another set of episodes or changes to the encoder can change the hash. The `--resume` flag continues from an existing model. Supply only the intended new experience because episode deduplication is local to one loader invocation.

### Inspect the 64 examples and reproduce the recall comparison

```sh
node --input-type=module <<'NODE'
import { loadDevelopmentEpisodes } from './training/dataset.ts'
import { createOnlineLearner, readOnlineCheckpoint } from './src/online-learner.ts'

const state = readOnlineCheckpoint('.learning/online-model.json')
const { episodes } = loadDevelopmentEpisodes(
  ['21bv3w', 'BiOQnJ', 'XpXmKP', 'YgsDmy'].map(id => '.benchmark/development-' + id)
)
const off = createOnlineLearner(state, { learn: false, recall: false })
const on  = createOnlineLearner(state, { learn: false })
const slots = state.memory
const blocks = [...state.heads, ...state.recurrent, state.policy, state.value]
console.log({
  parameters: blocks.reduce((sum, block) => sum + block.w.length, 0),
  updates: state.updates, slots: slots.length,
  preferences: slots.filter(e => e.preference).length,
  failures: slots.filter(e => e.target[0] === 1).length,
  slot30: slots[30].target
})
let changedScores = 0, changedWinner = 0, eligible = 0, without = 0, withRecall = 0
for (const { rows } of episodes) {
  for (const row of rows) {
    const a = off.choose(row), b = on.choose(row)
    if (row.candidates.some(c => off.score(row, c) !== on.score(row, c))) changedScores++
    if (a !== b) changedWinner++
    if (row.outcome !== 'succeeded' || row.routeProbe) continue
    eligible++
    if (a === row.selected) without++
    if (b === row.selected) withRecall++
  }
}
console.log({ changedScores, changedWinner, eligible, without, withRecall })
NODE
```

### Reproduce the single-failure test

```sh
node --input-type=module <<'NODE'
import { createOnlineLearner } from './src/online-learner.ts'
const c = {
  segment: 1, phase: 'project', objective: { item: 'sweet_berries', quantity: 1 },
  before: { inventory: {}, stocked: 0, health: 20, hunger: 20 },
  tableVisible: false, chestVisible: true, nearbyHostiles: 0,
  candidates: ['north', 'east', 'south'].map(d => ({
    id: 'explore_' + d, distance: 14, triedRecently: false, failedRecently: false,
  })),
}
const run = createOnlineLearner(undefined, { guard: false, recall: false })
const row = { ...c, selected: run.choose(c), outcome: 'failed', after: c.before }
run.observe(row)
const saved = run.snapshot()
for (const recall of [false, true]) {
  const probe = createOnlineLearner(saved, { guard: false, learn: false, recall })
  console.log(recall, probe.choose(c), c.candidates.map(a => probe.score(c, a).toFixed(6)))
}
NODE
```

Reproduce the two-task comparison with `npm run test:retention -- --demonstrations` or omit `--demonstrations` to use outcomes alone. Both runs evaluate replay on and off. The program accepts the same repeated `--input` paths as the trainer. For the separate live experiment and its failure analysis, see the [live benchmark review](BENCHMARK.md).

## Generalist v4

The [online learner](../src/online-learner.ts) reads three checkpoint formats. v2 is the original online network. v3 reuses eight previously inactive interaction slots for recipe information and has a second random stream for replay. v4 requires a v3 recipe checkpoint and adds an offline-trained [network](../src/generalist.ts) for scoring the available skills. A copy of the original checkpoint supplies all initial online weights, optimizer moments, experience entries and random state. The migration validates the exact feature names, layer shapes, finite parameters and scale.

| Component | Shape or rule | Parameters | Changes during play |
| --- | --- | ---: | --- |
| Outcome, preference, value and recurrent components | Same as v3 | 1,704 | During adaptive play |
| Candidate features to hidden layer | 44 × 96 plus 96 biases, ReLU | 4,320 | Frozen |
| Second hidden layer | 96 × 48 plus 48 biases, ReLU | 4,656 | Frozen |
| Candidate logit | 48 weights plus one bias | 49 | Frozen |
| Total | Selected model | 10,729 | 1,704 eligible for online updates |

The smaller control uses hidden widths 16 and 8 for 865 additional parameters. The replay buffer, recurrent activations, lookup tables and optimizer moments are state. They are excluded from the parameter count. The [session ledger](../benchmark/session-evidence.ts) checks the offline head stayed frozen and lists every coefficient. The online update count is independent of the number of offline optimizer steps.

### How an order becomes a choice

1. The [project controller](../src/projects.ts) proposes a goal from the observed supplies. It tracks completed items, temporary failures and a step budget. It can compare production and building proposals when field scanning is enabled. It never reads a score from an evaluator.
2. The [executor](../src/gameplay.ts) supplies the skills it can attempt. In production mode the field scan records mature sources. Harvesting rechecks maturity, identity and reach before digging. A tracked drop must increase inventory. A crafting action must be available through the installed recipe registry. A confirmed one-item deposit has to increase verified stock and lower inventory.
3. The [recipe walk](../src/recipes.ts) subtracts known stock and inventory, accounts for batches, and expands prerequisites. When the job needs storage it plans the chest first. In the workshop the simulator supplies one route per recipe. The separate inventory experiment uses a different recipe graph, with alternative ingredients.
4. The [encoder](../src/generalist.ts) produces a 44-value row for each candidate. Features cover action type, relation to the target, ingredient depth, deficit, batch size, material competition, station access, inventory and stock, recent attempts, distance and menu statistics. No item names or target class IDs are embedded in this head.
5. The trained head assigns one logit per row, sharing the same weights across menu lengths and actions. The controller filters choices for completion and retry validity. The learner picks the largest score among eligible choices. The generic `free_play` placeholder bypasses the new branch, so a neutral walk receives no additional score.

```text
online = credit + 0.7 × acquisition + deposit − failure + preference
score  = online + 0.3 × recall + scale × offline_logit
```

For example, to store a book when leather is already held, the recipe walk identifies three paper and three cane. With a working table and no cane, a harvest is useful. After three cane, crafting a paper batch is useful. A legal book recipe then becomes the direct target. The learned scores determine the order of eligible actions. The controller still has authority to require an inspection or deposit. No sequence of rewards can create an action missing from the menu.

### Training and continual adaptation

The [menu builder](../training/generalist/prepare.ts) combines local teacher actions with paths reconstructed from the [Plancraft training split](https://github.com/gautierdag/plancraft/tree/7617e9ff0c68e3158e3ba8ea260e6d83c454ba6f). The [NumPy trainer](../training/generalist/train.py) subtracts each menu's largest logit, computes a softmax over that menu alone, and minimizes the negative log probability of the demonstrated action. Each menu contributes equally. The sampler draws 96 menus with replacement for each of 1,344 steps. Adam uses moments 0.9 and 0.999, epsilon 1e-8, a global gradient norm cap of 3 and a learning rate of `0.003 × (1 − 0.85 × epoch / 12)` for zero-based epochs 0 through 11. The scale and layer widths were selected on validation. The exported head contains trained weights and biases, with the output neuron first in each weight matrix.

During play the old learner can keep predicting acquisition, deposit, failure and credit, update its preference and recurrent weights, and refresh up to 64 experiences. A demonstration trains the original preference head against a competing action. The residual branch is frozen through these updates. Replay samples three older examples when enabled. It uses a separate random stream from memory admission. Neither the new features nor the current map become a permanent key in this original memory. Disabling recall preserved all 598 successes on the 600-order test. The [new navigation study](../benchmark/results/generalist/routes.csv) separately tests a site-and-goal keyed 64-visit history. Its 417-parameter scorer runs only on abstract junctions and is excluded from the deployed model total.

For model hashes, seed-level results, limitations and the two malformed fixtures see [the generalist study](studies/GENERALIST.md).

### Learning to search after a source disappears

The first version of the head saw materials nearby in almost every demonstration. The [new training stream](../training/generalist/search-data.ts) introduces orders with no currently visible source for one ingredient. An additional patch appears after a simulated search. The teacher uses only the visible menu when it recommends searching. Its demonstration may choose any offered heading. The simulator alone owns the reveal schedule.

The [second training stage](../training/generalist/search_train.py) starts with the validation-selected offline head. For one round of data aggregation, the original model acts in 150 training scenarios. When a different action is useful the teacher labels that state. Feature-identical choices are treated as equivalent. A matched control runs the same number of optimizer steps on earlier menus. The new checkpoint keeps the same layer sizes. The separate smaller control updates its original online network through the demonstration pathway.

In a strict heading test, the extra head sometimes rewards repeating a recent direction enough to overwhelm a preference for a new one. The [diagnosis](../benchmark/results/generalist/direction-scores.csv) separates this contribution from recall and other online scores. The [combined checkpoint](../training/generalist/combined.ts) pairs the newly adapted online state, including its memory, with the frozen corrected head. It adds no new parameters and was evaluated after examining those cases.

An optional [search controller](../src/search-control.ts) suppresses headings already attempted in a four-heading cycle. After six search moves it allows relevant acquisitions, placement and delivery, and stops a blocked project if no such choice exists. A verified gain of a needed item resets the count. This is a controller intervention. Its benefits and early-abandonment failures are measured separately. It does not use the isolated junction scorer.

### Giving items to a player

The [delivery skill](../src/gameplay.ts) handles the physical throw once an order is ready. The [handoff guard](../src/handoff.ts) identifies a new nearby drop by item type and entity identity. It ignores stacks present before the toss and keeps the agent from treating the outgoing item as a supply to retrieve. A recipient collection event and a decrease in the sender's inventory mean different things. The former can end a short settling wait, while only the latter determines how many more items to throw. The benchmark checks the recipient's inventory directly on Paper.

Ordinary play now waits one physics tick after aiming near the player's feet and rechecks the player's position before throwing. The aim point rises gradually from 0.15 to at most 0.50 blocks above the feet when the players are closer than two blocks. The sender allows up to 650 ms for the stack to settle before announcing a drop. These are shared TypeScript skill settings. They do not update policy weights, add an action to the menu or write a memory. See the [paired delivery experiment](studies/V51-SURVIVAL.md#delivery-repair-protocol).

## V5.1 recurrent extension

The [temporal network](../agent/temporal.py) adds 66,436 parameters without resizing the original V3 base or the V5 dense scorer. It processes eight past action and feedback records through fast and slow GRUs. A separate recurrent encoder reads signed visits to score directions. The [policy](../agent/continual.py) updates these components on observed transitions and saves their weights in a versioned head. The [V5.1 report](studies/V51.md#what-changed) details the inputs, update rules, compatibility checks and reversal tests. V5.1 remains optional.

## Python V5

The [V5 study](studies/V5.md) keeps Minecraft interactions in TypeScript. The [bridge](../src/python-bridge.ts) starts a local Python child for the session. It sends one JSON request per decision or observation over standard input. The [worker](../agent/worker.py) returns the chosen action, the scores, or an updated state. A missing or stalled worker ends the Python session. There is no network inference service.

1. TypeScript builds a menu using observed inventory, position, blocks, action history and the current objective. It calculates recipe demand, eight recipe inputs and the 44 general features per candidate. The shared [action filter](../src/online-learner.ts) enforces delivery and retry rules. Open-world projects also reserve materials.
2. [Python V3](../agent/legacy.py) constructs the 274 inputs, including 36 gated temporal coordinates. It estimates failure, acquisition, deposit, future credit and learned preference. Episodic recall uses the same three nearest eligible memories as TypeScript. The V4 port also evaluates the original fixed dense network. NumPy handles these paths in float64.
3. [V5](../agent/adaptive.py) adds a separate [PyTorch scorer](../agent/network.py) to a recipe-aware V3 base. The selected widths are 44 → 660 → 330 → 1 with ReLU after each hidden layer. The matrices and biases contain 248,161 float32 parameters. Adding the 1,704 legacy coefficients yields 249,865. Each candidate receives the base score plus its network output and any spatial recall. The best eligible action wins. A neutral `free_play` menu bypasses the extra scorer and site memory. Existing safety and movement routines still handle water, eating and pathfinding.
4. Each completed skill supplies feedback. A cancellation resets transient context. In frozen mode the recurrent state can advance but learned parameters and stored experience stay fixed. In adaptive mode the base keeps its own update rule. The extra network trains on multiple-choice menus following failures, verified acquisition of a target or useful ingredient, confirmed deposits and demonstrations. A successful walk alone cannot train the head.

### Spatial and goal memory

The V3 reservoir stays at 64 examples. A separate list holds at most 64 visits, newest first. The open-world key uses the session name, dimension and the floor of each coordinate divided by eight. Retrieval also requires the same target item and compass action. A failed exit records −1. A gain on that exit or on the immediately following pickup, gathering, foraging or harvesting action in the same segment records +1. A reset discards pending credit. The three newest matches contribute 0.5, 0.25 and 0.125 times their signed rewards. Unseen sites contribute zero. The controlled Paper comparison supplied no site history. The paired junction study isolates this mechanism.

### Online updates and persistence

The additional network uses SGD at 0.0004 with global gradient norm clipped at one. A positive example minimizes negative log probability of the chosen action. A failure minimizes negative log probability of all alternatives together. This avoids inventing a specific winning action. A constant output bias cancels in the menu softmax. Its zero observed change is expected. The protected variant adds four rotating examples from 96 fixed training anchors at weight 0.25 each, and one example from a separate 64-menu replay queue at weight 0.25 when available. The comparison disables both additions together while preserving V3 replay. The observed validation losses and forgotten choices are in [the learning study](studies/V5.md#online-learning).

`open-model.json` stores the legacy weights, optimizer moments, memory and random streams. `open-head.json` stores network weights, feature names, update count, anchors, replay and visits. The session loader chooses the same prefix for both files. Live workers read the open pair and auditors start from the initial pair. Each adaptive save replaces the two files separately, then publishes both SHA-256 hashes in `open-pair.json`. A mismatched live pair is rejected. A crash between file replacements still requires recovery from a consistent copy. [Replay](../benchmark/free-audit.ts) checks both against the logged decisions and feedback. A restored pair starts a new episode, without a pending walk or transient recurrent activations. Session identifiers prevent a new world from using a different world's location records.

### Legal actions and online learning

For new V5 and V5.1 sessions, the TypeScript controller supplies the allowed action IDs before it applies outcome feedback. The Python worker restricts route reranking to those headings. It keeps the original feature vectors, selects legal rows and remaps the chosen index when it creates preference examples. Both menu networks train on those alternatives. With only one choice, the model still records action outcomes, including site evidence, and skips the preference comparison. [Tests and limitations](studies/V51-RELIABILITY.md) include the restart check and the experimental site-specific memory cutoff.

## V5.2 route sequence experiment

The [new scorer](../agent/route_sequence.py) uses the existing 64-visit memory. It encodes up to 12 prior observations for the current site, goal and legal exits. A shared 32-unit GRU reads those observations from each candidate's perspective. Its 4,481 additional parameters bring the stored model to 320,782, including the bypassed V5.1 route layer. Only the attempted exit receives online route feedback. When pickup follows a successful walk, the [policy](../agent/sequence_policy.py) associates that feedback with the legal exits at departure. The inherited controller preserves the best exploration score relative to other skills.

The optional [Bayesian filter](../agent/belief.py) estimates productive directions under six combinations of noise and change rates. It can pool the likelihood of those rates within a world and dimension while keeping the direction estimates specific to each site and goal. The saved candidate leaves this option off. The [offline study](studies/V52.md#verified-results) reports the filter alone, the hybrid and the original controllers separately.
