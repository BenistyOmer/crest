import { t } from "../../i18n";
import { Group } from "../../ui/controls";
import { SecretRow } from "../settings/SettingsView";

/** Settings → Connections → Stripe: the restricted key the bar's Revenue widget reads with. */
export function RevenueSettings() {
  return (
    <Group title="Stripe" id="settings-stripe">
      <SecretRow
        name="stripe.key"
        icon="key"
        label={t("Eingeschränkter Schlüssel")}
        hint={t("Für das Umsatz-Widget der Taskleiste: nur Lesezugriff auf Saldo und Abonnements")}
      />
    </Group>
  );
}
