import '~/styles/marketing.css'

import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { Footer } from '~/components/Footer'
import { LogoIcon } from '~/components/icons/LogoIcon'
import { LanguageToggle } from '~/components/LanguageToggle'
import { AppearanceToggle } from '~/components/AppearanceToggle'
import { AccountMenuButton } from '~/features/profile/AccountMenu'

interface MarketingLayoutProps {
  children: ReactNode
  header?: ReactNode
}

export function MarketingLayout({ children, header }: MarketingLayoutProps) {
  return (
    <div className="mkt-layout">
      {header ?? <DefaultMarketingHeader />}
      <main className="mkt-layout-main">{children}</main>
      <Footer />
    </div>
  )
}

function DefaultMarketingHeader() {
  return (
    <nav className="mkt-nav">
      <div className="mkt-nav-inner">
        <Link to="/" className="mkt-nav-logo">
          <LogoIcon />
          MOST PEOPLE
        </Link>

        <div className="mkt-nav-cta">
          <AppearanceToggle />
          <LanguageToggle />
          <AccountMenuButton />
        </div>
      </div>
    </nav>
  )
}
