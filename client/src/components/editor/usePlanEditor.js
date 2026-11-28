import { useCallback, useRef, useState } from 'react'
import { errorMessage } from '../../services/api'
import { rebuildPlan } from '../../services/plans'
import { toSpec, withIds } from './editing'

const HISTORY = 100

// The plan being edited and its undo / redo history. Every change goes to
// the server, which redraws the walls, sizes, checks and cost; the history
// keeps the redrawn plans, so undo and redo need no round trip.
export default function usePlanEditor(initial) {
  const [history, setHistory] = useState(() => ({ plan: withIds(initial), past: [], future: [] }))
  const [busy, setBusy] = useState(false)
  const [notes, setNotes] = useState([])
  const [error, setError] = useState('')
  const busyRef = useRef(false)

  // returns whether the change went through
  const commit = useCallback(async (next) => {
    if (busyRef.current) return false
    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      const { plan, notes: dropped } = await rebuildPlan(toSpec(next))
      setHistory((h) => ({
        plan: withIds({ ...h.plan, ...plan }),
        past: [...h.past, h.plan].slice(-HISTORY),
        future: [],
      }))
      setNotes(dropped || [])
      return true
    } catch (err) {
      setError(errorMessage(err, 'That change could not be drawn.'))
      return false
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }, [])

  const undo = useCallback(() => {
    if (busyRef.current) return
    setNotes([])
    setHistory((h) => (h.past.length ? { plan: h.past.at(-1), past: h.past.slice(0, -1), future: [h.plan, ...h.future] } : h))
  }, [])

  const redo = useCallback(() => {
    if (busyRef.current) return
    setNotes([])
    setHistory((h) => (h.future.length ? { plan: h.future[0], past: [...h.past, h.plan], future: h.future.slice(1) } : h))
  }, [])

  return {
    plan: history.plan,
    changes: history.past.length,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    busy,
    notes,
    error,
    commit,
    undo,
    redo,
    clearNotes: () => setNotes([]),
    clearError: () => setError(''),
  }
}
