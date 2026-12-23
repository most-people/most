import { useState, useEffect, useCallback, useRef } from 'react'
import { Icon } from '@iconify/react'
import {
  Search,
  Cloud,
  Play,
  Terminal,
  Bot,
  AtSign,
  MessageCircle,
  Smartphone,
  Globe,
  Send,
  Music,
  RotateCw,
  Wifi,
} from 'lucide-react'
import { useI18n } from '~/lib/i18n'

interface PingTarget {
  name: string
  host: string
  category: PingCategory
  icon: string
  fallback: React.ReactNode
}

type PingCategory = 'essential' | 'developer' | 'ai' | 'social' | 'messaging'

interface PingResult {
  status: 'pending' | 'ok' | 'timeout'
  latency: number
}

const TARGETS: PingTarget[] = [
  {
    name: 'IPCheck.ing',
    host: 'ipcheck.ing',
    category: 'essential',
    icon: 'https://ipcheck.ing/favicon.svg',
    fallback: <Globe size={20} />,
  },
  {
    name: 'Google',
    host: 'google.com',
    category: 'essential',
    icon: 'logos:google-icon',
    fallback: <Search size={20} />,
  },
  {
    name: 'Cloudflare',
    host: 'www.cloudflare.com',
    category: 'developer',
    icon: 'logos:cloudflare-icon',
    fallback: <Cloud size={20} />,
  },
  {
    name: 'YouTube',
    host: 'youtube.com',
    category: 'social',
    icon: 'logos:youtube-icon',
    fallback: <Play size={20} />,
  },
  {
    name: 'GitHub',
    host: 'github.com',
    category: 'developer',
    icon: 'simple-icons:github',
    fallback: <Terminal size={20} />,
  },
  {
    name: 'ChatGPT',
    host: 'chatgpt.com',
    category: 'ai',
    icon: 'logos:openai-icon',
    fallback: <Bot size={20} />,
  },
  {
    name: '豆包',
    host: 'www.doubao.com',
    category: 'ai',
    icon: 'thesvg-color:doubao',
    fallback: <Bot size={20} />,
  },
  {
    name: 'DeepSeek',
    host: 'www.deepseek.com',
    category: 'ai',
    icon: 'logos:deepseek-icon',
    fallback: <Bot size={20} />,
  },
  {
    name: 'X',
    host: 'x.com',
    category: 'social',
    icon: 'logos:x',
    fallback: <AtSign size={20} />,
  },
  {
    name: 'Apple',
    host: 'apple.com',
    category: 'essential',
    icon: 'logos:apple',
    fallback: <Smartphone size={20} />,
  },
  {
    name: 'Telegram',
    host: 'telegram.org',
    category: 'messaging',
    icon: 'logos:telegram',
    fallback: <Send size={20} />,
  },
  {
    name: '微信',
    host: 'weixin.qq.com',
    category: 'messaging',
    icon: 'thesvg-color:wechat',
    fallback: <MessageCircle size={20} />,
  },
  {
    name: 'TikTok',
    host: 'tiktok.com',
    category: 'social',
    icon: 'simple-icons:tiktok',
    fallback: <Music size={20} />,
  },
]

const CATEGORIES: PingCategory[] = [
  'essential',
  'developer',
  'ai',
  'social',
  'messaging',
]

const TIMEOUT = 5000
const STAGGER_MS = 50
const FAST_MS = 200
const SLOW_MS = 1000

function getLatencyTone(latency: number) {
  if (latency < FAST_MS) return 'is-success'
  if (latency < SLOW_MS) return 'is-warning'
  return 'is-error'
}

function getProbeOptions(host: string) {
  return {
    url: `https://${host}/robots.txt`,
    method: 'GET' as const,
  }
}

function BrandIcon({
  icon,
  fallback,
}: {
  icon: string
  fallback: React.ReactNode
}) {
  const [loaded, setLoaded] = useState(false)
  const isUrl = icon.startsWith('https://')
  const src = isUrl
    ? icon
    : `https://api.iconify.design/${icon.replace(':', '/')}.svg`

  useEffect(() => {
    const img = new Image()
    img.onload = () => setLoaded(true)
    img.onerror = () => setLoaded(false)
    img.src = src
  }, [src])

  return (
    <span className="brand-icon-wrap">
      <span className={`brand-icon-fallback ${loaded ? 'hidden' : ''}`}>
        {fallback}
      </span>
      <span className={`brand-icon-real ${loaded ? 'visible' : ''}`}>
        {isUrl ? (
          <img src={icon} width={20} height={20} alt="" />
        ) : (
          <Icon icon={icon} width={20} height={20} />
        )}
      </span>
    </span>
  )
}

export function PingPanel() {
  const { t, formatNumber } = useI18n()
  const [results, setResults] = useState<Map<string, PingResult>>(new Map())
  const [runningAll, setRunningAll] = useState(false)
  const abortRefs = useRef<Map<string, AbortController>>(new Map())

  useEffect(() => {
    document.title = t('ping.meta.title')
  }, [t])

  const runSingleTest = useCallback((host: string) => {
    setResults(prev => {
      const m = new Map(prev)
      m.set(host, { status: 'pending', latency: 0 })
      return m
    })

    const controller = new AbortController()
    abortRefs.current.set(host, controller)

    const start = performance.now()

    const finish = (status: PingResult['status'], latency: number) => {
      setResults(prev => {
        const m = new Map(prev)
        m.set(host, { status, latency })
        return m
      })
    }

    const timer = setTimeout(() => {
      controller.abort()
    }, TIMEOUT)

    const probe = getProbeOptions(host)
    fetch(probe.url, {
      method: probe.method,
      mode: 'no-cors',
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(() => {
        clearTimeout(timer)
        finish('ok', Math.round(performance.now() - start))
      })
      .catch(() => {
        clearTimeout(timer)
        finish('timeout', 0)
      })
  }, [])

  const runAllTests = useCallback(() => {
    setRunningAll(true)
    const next = new Map<string, PingResult>()
    TARGETS.forEach(t => {
      next.set(t.host, { status: 'pending', latency: 0 })
    })
    setResults(next)

    const pending = new Set(TARGETS.map(t => t.host))

    TARGETS.forEach((target, index) => {
      const controller = new AbortController()
      abortRefs.current.set(target.host, controller)
      setTimeout(() => probeTarget(target, controller), STAGGER_MS * index)
    })

    function probeTarget(target: PingTarget, controller: AbortController) {
      const start = performance.now()

      const finish = (status: PingResult['status'], latency: number) => {
        if (!pending.has(target.host)) return
        pending.delete(target.host)
        setResults(prev => {
          const m = new Map(prev)
          m.set(target.host, { status, latency })
          return m
        })
        if (pending.size === 0) {
          setRunningAll(false)
        }
      }

      const timer = setTimeout(() => {
        controller.abort()
      }, TIMEOUT)

      const probe = getProbeOptions(target.host)
      fetch(probe.url, {
        method: probe.method,
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal,
      })
        .then(() => {
          clearTimeout(timer)
          finish('ok', Math.round(performance.now() - start))
        })
        .catch(() => {
          clearTimeout(timer)
          finish('timeout', 0)
        })
    }
  }, [])

  useEffect(() => {
    runAllTests()
    return () => {
      abortRefs.current.forEach(c => c.abort())
      abortRefs.current.clear()
    }
  }, [runAllTests])

  return (
    <div className="ping-internet-panel">
      <div className="ping-header">
        <div className="ping-title-wrap">
          <Wifi size={28} className="ping-title-icon" />
          <div>
            <h1 className="ping-title">{t('ping.title')}</h1>
            <p className="ping-subtitle">{t('ping.subtitle')}</p>
          </div>
        </div>
        <button
          className="btn btn-icon"
          onClick={runAllTests}
          disabled={runningAll}
          aria-label={t('ping.retryAll')}
          title={t('ping.retryAll')}
        >
          <RotateCw size={18} className={runningAll ? 'ping-spin' : ''} />
        </button>
      </div>

      <div className="ping-categories">
        {CATEGORIES.map(category => (
          <section key={category} className="ping-category">
            <h2 className="ping-category-title">
              {t(`ping.category.${category}`)}
            </h2>
            <div className="ping-grid">
              {TARGETS.filter(target => target.category === category).map(
                target => {
                  const result = results.get(target.host)
                  const isPending = !result || result.status === 'pending'
                  const isTimeout = result?.status === 'timeout'

                  return (
                    <div
                      key={target.host}
                      className={`ping-card ui-glass-surface ui-glass-surface-interactive ${isPending ? 'pending' : ''}`}
                    >
                      <div className="ping-card-top">
                        <span className="ping-card-icon">
                          <BrandIcon
                            icon={target.icon}
                            fallback={target.fallback}
                          />
                        </span>
                        <a
                          href={`https://${target.host}`}
                          target="_blank"
                          rel="noreferrer"
                          className="ping-card-name"
                        >
                          {target.name}
                        </a>
                        <button
                          className="ping-card-refresh"
                          onClick={() => runSingleTest(target.host)}
                          disabled={isPending}
                          aria-label={t('ping.retryOne', { name: target.name })}
                          title={t('ping.retry')}
                        >
                          <RotateCw
                            size={13}
                            className={isPending ? 'ping-spin' : ''}
                          />
                        </button>
                      </div>

                      <div className="ping-card-bottom">
                        {isPending ? (
                          <span className="ping-pulse-dot" />
                        ) : (
                          <span
                            className={`ping-status-label ${isTimeout ? 'is-error' : 'is-success'}`}
                          >
                            {isTimeout
                              ? t('ping.unavailable')
                              : t('ping.available')}
                          </span>
                        )}

                        <span
                          className={`ping-latency ${
                            isPending
                              ? 'is-muted'
                              : isTimeout
                                ? 'is-error'
                                : getLatencyTone(result!.latency)
                          }`}
                        >
                          {isPending
                            ? '--'
                            : isTimeout
                              ? t('ping.timeout')
                              : `${formatNumber(result!.latency)} ms`}
                        </span>
                      </div>
                    </div>
                  )
                }
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
