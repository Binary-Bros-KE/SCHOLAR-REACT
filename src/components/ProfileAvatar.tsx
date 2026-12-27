import { useEffect, useState } from "react";
import { request, type Choice } from "../lib/api";
import { contextQuery } from "../lib/staff";
import { PROFILE_CHANGED } from "../features/Settings";

// The signed-in person's photo in the sidebar, or their initial; reloads when Settings changes it.
export function ProfileAvatar({ choice, name }: { choice: Choice; name: string }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const q = contextQuery(choice);
  useEffect(() => {
    let active = true;
    const load = () =>
      request<{ photo: string | null }>("/web/profile?" + q)
        .then((p) => active && setPhoto(p.photo))
        .catch(() => {});
    void load();
    window.addEventListener(PROFILE_CHANGED, load);
    return () => {
      active = false;
      window.removeEventListener(PROFILE_CHANGED, load);
    };
  }, [q]);
  return <div className="avatar">{photo ? <img src={photo} alt="" /> : name[0]}</div>;
}
