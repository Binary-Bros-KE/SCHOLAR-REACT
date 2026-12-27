import { useState } from "react";
import { Brand } from "./Brand";
import { Icon } from "./Icon";
import { DEFAULT_SIGN_IN_PHOTO, signInPhotoUrl } from "../lib/api";
import type { SignInPhoto } from "../lib/theme";
// Desktop sign-in cover: the school's photo (or the shipped default) with the message set on
// solid plates, so it stays readable on any photo. Hidden on phones, where the form comes first.
export function SignInStory({ photo }: { photo: SignInPhoto }) {
  const [failed, setFailed] = useState<string[]>([]);
  const own = signInPhotoUrl(photo),
    src = [own, DEFAULT_SIGN_IN_PHOTO].find((u) => !failed.includes(u));
  return (
    <section className={"entry-story" + (src ? "" : " no-photo")}>
      {src && (
        <img
          key={src}
          className="story-photo"
          src={src}
          alt=""
          decoding="async"
          onError={() => setFailed((f) => [...f, src])}
        />
      )}
      <div className="story-plate story-brand">
        <Brand light />
      </div>
      <div className="story-plate story-main">
        <span className="story-chip">For colleges, institutes &amp; universities</span>
        <h1>
          More time for
          <br />
          <mark>what matters.</mark>
        </h1>
        <p>Admissions, fees, classes and results on one desk, for every department of your institution.</p>
        <ul className="story-points">
          <li>
            <Icon name="users" size={15} /> Admissions
          </li>
          <li>
            <Icon name="book" size={15} /> Fees &amp; finance
          </li>
          <li>
            <Icon name="check" size={15} /> Classes &amp; results
          </li>
        </ul>
      </div>
    </section>
  );
}
