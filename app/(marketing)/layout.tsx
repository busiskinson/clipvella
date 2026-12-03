/** Public pages (the landing page): no app shell, no session needed. */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
