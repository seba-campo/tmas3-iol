import { AdvisorHeader } from '@/components/advisor-header'
import { PortfolioAdvisor } from '@/components/portfolio-advisor'

export default function Page() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pb-16 pt-8 sm:px-6 lg:px-8">
      <AdvisorHeader />
      <PortfolioAdvisor />
    </main>
  )
}
