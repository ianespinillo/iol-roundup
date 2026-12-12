import { dehydrate, HydrationBoundary, QueryClient } from "@tanstack/react-query";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { Dashboard } from "@/components/dashboard";
import { Loading } from "@/components/feedback";
import { balancesQuery, portfolioQuery, routesQuery } from "@/lib/api/queries";
import { TOKEN_COOKIE } from "@/lib/session";

export default function DashboardPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Prefetched />
    </Suspense>
  );
}

/** Starts the dashboard reads on the server; failures are retried in the browser. */
async function Prefetched() {
  const token = (await cookies()).get(TOKEN_COOKIE)?.value;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (token) {
    await Promise.all([
      client.prefetchQuery(balancesQuery(token)),
      client.prefetchQuery(routesQuery(token)),
      client.prefetchQuery(portfolioQuery(token)),
    ]);
  }
  return (
    <HydrationBoundary state={dehydrate(client)}>
      <Dashboard />
    </HydrationBoundary>
  );
}
