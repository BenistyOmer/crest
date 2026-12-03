import { ArrowClockwise, Bed, HardDrives, Lock, Monitor, Power } from "../../ui/iconset";
import { t } from "../../i18n";
import type { OverviewPowerAction } from "./powerActions";

const icons = { lock: Lock, displayOff: Monitor, sleep: Bed, hibernate: HardDrives, restart: ArrowClockwise, shutdown: Power };

export function powerButtonInfo(id: OverviewPowerAction) {
  const label = {
    lock: () => t("Sperren"),
    displayOff: () => t("Bildschirme ausschalten"),
    sleep: () => t("Energie sparen"),
    hibernate: () => t("Ruhezustand"),
    restart: () => t("Neu starten"),
    shutdown: () => t("Herunterfahren"),
  };
  return { icon: icons[id], label: label[id](), confirm: id !== "lock" && id !== "displayOff" };
}
