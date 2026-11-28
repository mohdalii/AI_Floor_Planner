import axios from 'axios'

const TOKEN_KEY = 'floor-planner-token'

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
}

const api = axios.create({ baseURL: '/api', timeout: 90000 })

api.interceptors.request.use((config) => {
  const token = tokenStore.get()
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export function errorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const data = error?.response?.data
  if (data && typeof data === 'object' && typeof data.message === 'string') {
    return data.message
  }
  if (error?.code === 'ECONNABORTED') {
    return 'The request took too long. Please try again.'
  }
  if (!error?.response || [502, 504].includes(error.response.status)) {
    return 'Cannot reach the server. Make sure the API server is running.'
  }
  return fallback
}

export default api
