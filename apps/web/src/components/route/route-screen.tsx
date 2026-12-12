"use client";

import { useRouter } from "next/navigation";
import { useRoute } from "@/lib/api/hooks";
import { ErrorNote, Loading } from "../feedback";
import { newDraft, RouteEditor } from "./route-editor";

/** `/rutas/[id]`; the id `nueva` starts an empty route. */
export function RouteScreen({ id }: { id: string }) {
  return id === "nueva" ? <NewRoute /> : <SavedRoute id={id} />;
}

function NewRoute() {
  const router = useRouter();
  return (
    <RouteEditor
      draft={newDraft()}
      panel="sheet"
      showWeights
      onSaved={(route) => router.replace(`/rutas/${route.id}`)}
      onDiscard={() => router.push("/rutas")}
    />
  );
}

function SavedRoute({ id }: { id: string }) {
  const route = useRoute(id);
  if (route.isError && !route.data) return <ErrorNote error={route.error} />;
  if (!route.data) return <Loading />;
  return (
    <RouteEditor key={route.data.version} route={route.data} panel="sheet" showWeights />
  );
}
