import { TERMS } from "@/features/legal/content";
import { LegalScreen } from "@/features/legal/LegalScreen";

export default function TermsScreen() {
  return <LegalScreen title="Terms of Use" source={TERMS} />;
}
