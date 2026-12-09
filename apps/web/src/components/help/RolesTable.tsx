import { Check, Minus, MapPin } from "lucide-react";
import { useTranslations } from "next-intl";
import { HELP_ROLES, HELP_SCREENS, ROLE_SCREENS, type Access } from "@/lib/help/roles";

// "Who does what" (ADR 0034): each role against the system's screens, from lib/help/roles.ts (checked against the API's permissions). A
// table a phone scrolls sideways inside its own box; every mark has words for a screen reader.
export function RolesTable() {
  const t = useTranslations("help");
  const tr = useTranslations("people.roles");
  return (
    <div className="space-y-3">
      <div className="relative overflow-x-auto rounded-2xl border border-neutral-200 bg-white">
        <table className="w-full min-w-[720px] border-collapse text-[15px]">
          <caption className="sr-only">{t("roles_caption")}</caption>
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50">
              <th scope="col" className="px-4 py-3 text-left font-semibold text-neutral-900">
                {t("roles_role")}
              </th>
              {HELP_SCREENS.map((screen) => (
                <th key={screen} scope="col" className="px-3 py-3 text-center font-semibold text-neutral-900">
                  {t(`screens.${screen}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {HELP_ROLES.map((role) => (
              <tr key={role} className="border-b border-neutral-100 last:border-0">
                <th scope="row" className="px-4 py-3 text-left font-semibold text-neutral-900">
                  {tr(role)}
                </th>
                {HELP_SCREENS.map((screen) => (
                  <td key={screen} className="px-3 py-3 text-center">
                    <Mark access={ROLE_SCREENS[role][screen]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-1 text-[14px] text-neutral-600">
        <li className="flex items-start gap-2">
          <MapPin className="mt-0.5 size-4 shrink-0 text-blue-700" strokeWidth={2} aria-hidden="true" />
          {t("roles_station_note")}
        </li>
        <li>{t("roles_admin_note")}</li>
      </ul>
    </div>
  );
}

function Mark({ access }: { access: Access }) {
  const t = useTranslations("help");
  if (access === "yes")
    return (
      <span className="inline-flex text-positive-600">
        <Check className="size-5" strokeWidth={2.5} aria-hidden="true" />
        <span className="sr-only">{t("access.yes")}</span>
      </span>
    );
  if (access === "station")
    return (
      <span className="inline-flex text-blue-700">
        <MapPin className="size-5" strokeWidth={2} aria-hidden="true" />
        <span className="sr-only">{t("access.station")}</span>
      </span>
    );
  return (
    <span className="inline-flex text-neutral-300">
      <Minus className="size-5" strokeWidth={2} aria-hidden="true" />
      <span className="sr-only">{t("access.no")}</span>
    </span>
  );
}
