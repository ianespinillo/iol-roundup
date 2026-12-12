import { Page } from "@/components/feedback";
import { StrategyForm } from "@/components/strategy-form";

export default function StrategyPage() {
  return (
    <Page
      title="Estrategia"
      description="Definí cómo se redondea cada compra y a dónde va la diferencia."
    >
      <StrategyForm />
    </Page>
  );
}
