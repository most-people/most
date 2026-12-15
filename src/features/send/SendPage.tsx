import { PairPanel } from '~/components/PairPanel'
import { MarketingHeader } from '~/components/MarketingHeader'
import { MarketingLayout } from '~/components/MarketingLayout'

export default function SendPage() {
  return (
    <MarketingLayout header={<MarketingHeader />}>
      <div className="ping-page">
        <PairPanel />
      </div>
    </MarketingLayout>
  )
}
