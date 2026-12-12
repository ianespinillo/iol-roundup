import { Suspense } from "react";
import { Loading } from "@/components/feedback";
import { RouteScreen } from "@/components/route/route-screen";

export default function RoutePage({ params }: PageProps<"/rutas/[id]">) {
  return (
    <div className="flex h-full min-h-[36rem] flex-col">
      <Suspense fallback={<Loading />}>
        {params.then(({ id }) => (
          <RouteScreen key={id} id={id} />
        ))}
      </Suspense>
    </div>
  );
}
