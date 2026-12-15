import { useMemo } from 'react'
import { useLocation, useNavigate } from '@tanstack/react-router'
import { PingPanel } from '~/components/PingPanel'
import { PairPanel } from '~/components/PairPanel'
import { MarketingHeader } from '~/components/MarketingHeader'
import { MarketingLayout } from '~/components/MarketingLayout'
import { SegmentedControl } from '~/components/ui'
import { useI18n } from '~/lib/i18n'

type PingMode = 'internet' | 'pair'

export default function PingPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  // #pair opens quick send, so the home page can link straight to it.
  const mode: PingMode = useLocation().hash === 'pair' ? 'pair' : 'internet'
  const options = useMemo(
    () => [
      { value: 'internet' as const, label: t('ping.mode.internet') },
      { value: 'pair' as const, label: t('ping.mode.pair') },
    ],
    [t]
  )
  const changeMode = (next: PingMode) =>
    navigate({
      to: '/ping/',
      hash: next === 'pair' ? 'pair' : '',
      replace: true,
    })

  return (
    <MarketingLayout header={<MarketingHeader />}>
      <div className="ping-page">
        <SegmentedControl<PingMode>
          ariaLabel={t('ping.mode.label')}
          className="ping-mode-control"
          options={options}
          value={mode}
          onChange={changeMode}
        />
        {mode === 'internet' ? <PingPanel /> : <PairPanel />}
      </div>
    </MarketingLayout>
  )
}
