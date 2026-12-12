import { Suspense } from "react";
import { Loading } from "@/components/feedback";
import { TransactionTrace } from "@/components/transaction-trace";

export default function TransactionPage({ params }: PageProps<"/movimientos/[id]">) {
  return (
    <Suspense fallback={<Loading />}>
      {params.then(({ id }) => (
        <TransactionTrace id={id} />
      ))}
    </Suspense>
  );
}
