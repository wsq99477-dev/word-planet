const cloudApi = uniCloud.importObject('study-api', { customUI: true })

const TOKEN_KEY = 'wp_token'
const USER_KEY = 'wp_user'

export function getToken() {
  return uni.getStorageSync(TOKEN_KEY) || ''
}

export function getCachedUser() {
  return uni.getStorageSync(USER_KEY) || null
}

export function saveAuth(token, user) {
  if (token) uni.setStorageSync(TOKEN_KEY, token)
  if (user) uni.setStorageSync(USER_KEY, user)
}

export function clearAuth() {
  uni.removeStorageSync(TOKEN_KEY)
  uni.removeStorageSync(USER_KEY)
}

async function invoke(method, ...args) {
  let res
  try {
    res = await cloudApi[method](getToken(), ...args)
  } catch (err) {
    console.error('[study-api]', method, err)
    throw new Error('网络异常，请检查网络后重试')
  }
  if (!res) throw new Error('服务无响应')
  if (res.code === 0) return res.data
  if (res.code === 401) {
    clearAuth()
    const pages = getCurrentPages()
    const route = pages.length ? pages[pages.length - 1].route : ''
    if (route !== 'pages/login/login') {
      uni.reLaunch({ url: '/pages/login/login' })
    }
    throw new Error(res.msg || '登录已过期，请重新登录')
  }
  throw new Error(res.msg || '操作失败')
}

export const api = {
  register: (payload) => invoke('register', payload),
  login: (payload) => invoke('login', payload),
  me: () => invoke('me'),
  getHome: () => invoke('getHome'),
  getBooks: () => invoke('getBooks'),
  setCurrentBook: (bookId) => invoke('setCurrentBook', bookId),
  getStudyQueue: (mode) => invoke('getStudyQueue', mode),
  submitAnswer: (payload) => invoke('submitAnswer', payload),
  getStats: () => invoke('getStats'),
  updateSettings: (payload) => invoke('updateSettings', payload),
  lookupWords: (spellings) => invoke('lookupWords', spellings),
  syncWords: () => invoke('syncWords'),
  importWords: () => invoke('importWords')
}
