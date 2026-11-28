import api from './api'

export async function generatePlan(requirements) {
  const { data } = await api.post('/plans/generate', requirements)
  return data
}

// a plan edited by hand -> { plan: redrawn, checked and priced again, notes }
export async function rebuildPlan(spec) {
  const { data } = await api.post('/plans/rebuild', { plan: spec })
  return data
}

export async function exportPlan(plan, format, title) {
  try {
    const response = await api.post(`/plans/export/${format}`, { plan, title }, { responseType: 'blob' })
    return response.data
  } catch (error) {
    // error bodies arrive as a Blob too; turn them back into JSON
    const body = error?.response?.data
    if (body instanceof Blob) {
      try {
        error.response.data = JSON.parse(await body.text())
      } catch {
        // not JSON - leave it
      }
    }
    throw error
  }
}

export async function listPlans() {
  const { data } = await api.get('/plans')
  return data.plans
}

export async function getPlan(id) {
  const { data } = await api.get(`/plans/${id}`)
  return data.plan
}

export async function savePlan({ name, requirements, plan }) {
  const { data } = await api.post('/plans', { name, requirements, plan })
  return data.plan
}

export async function renamePlan(id, name) {
  const { data } = await api.patch(`/plans/${id}`, { name })
  return data.plan
}

// replace a saved plan with its edited version
export async function updatePlan(id, plan) {
  const { data } = await api.patch(`/plans/${id}`, { plan })
  return data.plan
}

export async function deletePlan(id) {
  await api.delete(`/plans/${id}`)
}
