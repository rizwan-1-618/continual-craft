// Isolated junction study. The caller must supply a stable site identity
// and evidence of a resource discovery. Finishing a walk is insufficient.
import { rank, validRanker, type Ranker } from './generalist.ts'

export const routeFeatures = ['seen', 'last', 'previous', 'third', 'fourth', 'wins', 'misses',
  'age', 'last_was_here', 'last_won_here', 'other_success', 'other_failure',
  'choices_seen', 'history_size', 'early_success', 'same_streak'] as const
export type Visit = { site: string; item: string; choice: string; found: boolean }
type Cue = Pick<Visit, 'site' | 'item'>
export type Mode = 'full' | 'site-blind' | 'goal-blind' | 'feedback-blind'

export function routeMenu(history: Visit[], cue: Cue, ids: string[], mode: Mode = 'full') {
  const past = history.filter(v => (mode === 'site-blind' || v.site === cue.site) &&
    (mode === 'goal-blind' || v.item === cue.item) && ids.includes(v.choice))
  const visits = mode === 'feedback-blind' ? [] : past
  const seen = new Set(visits.map(v => v.choice))
  return ids.map(id => {
    const own = visits.filter(v => v.choice === id)
    const wins = own.filter(v => v.found).length
    const previous = (k: number) => own[k] ? (own[k].found ? 1 : -1) : 0
    const age = visits.findIndex(r => r.choice === id)
    const x = [!!own.length, previous(0), previous(1), previous(2), previous(3),
      Math.min(wins / 6, 1), Math.min((own.length - wins) / 6, 1),
      age < 0 ? 1 : Math.min(age / 10, 1), visits[0]?.choice === id,
      visits[0]?.choice === id && visits[0]?.found,
      visits.slice(0, 4).some(v => v.choice !== id && v.found),
      visits.slice(0, 4).some(v => v.choice !== id && !v.found),
      seen.size / ids.length, Math.min(visits.length / 12, 1),
      own.slice(0, 3).filter(r => r.found).length / 3,
      !!own[1] && own[0].found === own[1].found].map(Number)
    if (!x.every(Number.isFinite) || x.length !== routeFeatures.length) throw new Error('Invalid route row')
    return x
  })
}

export function createRouteMemory(net?: Ranker, mode: Mode = 'full', capacity = 64) {
  if (net && !validRanker(net, routeFeatures)) throw new Error('Invalid junction scorer')
  if (!Number.isSafeInteger(capacity) || capacity < 0 || capacity > 64) throw new Error('Invalid capacity')
  const history: Visit[] = []
  return {
    observe(visit: Visit) {
      history.unshift({ ...visit })
      if (history.length > capacity) history.pop()
    },
    rows(cue: Cue, ids: string[]) { return routeMenu(history, cue, ids, mode) },
    choose(cue: Cue, ids: string[]) {
      if (!ids.length || ids.some(id => !/^explore_(north|east|south|west)$/.test(id))) return
      const x = routeMenu(history, cue, ids, mode)
      // The hand rule favors the last successful route over an untried
      // option. Break equal scores by menu order in every arm.
      const scores = x.map(row => net ? rank(net, row) : row[1] - .01 * row[7] * row[1])
      return ids[scores.indexOf(Math.max(...scores))]
    },
    snapshot: () => structuredClone(history),
  }
}
