import { useSyncExternalStore } from "react";
import { brandImageUrl } from "../lib/api";
import type { RememberedBrand } from "../lib/theme";
// The school whose brand is shown, set by App. A school's own logo and short name replace
// School Desk's everywhere the brand appears; the tagline always stays.
let current: RememberedBrand = null;
const subscribers = new Set<() => void>();
export function setSchoolBrand(next: RememberedBrand) {
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  current = next;
  subscribers.forEach((s) => s());
}
const subscribe = (s: () => void) => {
  subscribers.add(s);
  return () => void subscribers.delete(s);
};
export function useSchoolBrand() {
  return useSyncExternalStore(subscribe, () => current);
}
export function Brand({ light = false }: { light?: boolean }) {
  const school = useSchoolBrand(),
    brand = school?.brand,
    name = brand?.shortName || brand?.name || "school desk";
  return (
    <div className={"brand " + (light ? "light" : "") + (brand?.logo ? " has-school-logo" : "")}>
      <span className="brand-icon">
        <img
          src={school && brand?.logo ? brandImageUrl(school.school, "logo", brand.version) : "/icon-192.png"}
          alt=""
          width={45}
          height={45}
        />
      </span>
      <span className="brand-text">
        <span className="brand-name">{name}</span>
        <span className="brand-caption">SCHOOL MANAGEMENT BY TANZ</span>
      </span>
    </div>
  );
}
// Just the school's logo (or School Desk's icon), e.g. the round badge on the sign-in card.
export function BrandMark({ className = "" }: { className?: string }) {
  const school = useSchoolBrand(),
    brand = school?.brand;
  return (
    <span className={"brand-mark " + className} aria-hidden="true">
      <img src={school && brand?.logo ? brandImageUrl(school.school, "logo", brand.version) : "/icon-192.png"} alt="" />
    </span>
  );
}
