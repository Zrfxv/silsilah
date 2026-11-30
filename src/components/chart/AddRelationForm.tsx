"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { PhotoField } from "@/components/ui/PhotoField";
import { Alert, StatusBadge } from "@/components/ui/primitives";
import {
  KIND_LABEL, blockingCandidates, buildRelationPayload, childParentRule, duplicatesUrl, fixedFatherName,
  fixedGenderFor, mapRelationError, shouldCheckDuplicates, submitBlocked,
  type DuplicateCandidateView, type DuplicateChoice, type Gender,
} from "@/lib/relation-form";
import type { AddSlotContext } from "./PersonPopup";

interface Related { id: string; fullName: string; gender: Gender }
interface AnchorDetail {
  father: Related | null;
  spouses: { marriageId: string; person: Related }[];
}

const DEBOUNCE_MS = 450;

async function errorOf(res: Response) {
  return (await res.json().catch(() => null))?.error ?? "Terjadi kesalahan";
}

async function uploadPhoto(personId: string, file: File): Promise<string | null> {
  try {
    const d = new FormData();
    d.set("photo", file);
    const res = await fetch(`/api/persons/${personId}/photo`, { method: "POST", body: d });
    return res.ok ? null : await errorOf(res);
  } catch {
    return "Koneksi terputus saat mengunggah foto";
  }
}

/** Relation form shown inside the chart popup. Posts to /api/persons/[id]/relations. */
export function AddRelationForm({ anchor, kind, back, close, canSetEmail = false }: AddSlotContext) {
  const router = useRouter();
  const uid = useId();
  const id = (n: string) => `${uid}-${n}`;
  const label = KIND_LABEL[kind];

  const [detail, setDetail] = useState<AnchorDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [gender, setGender] = useState<Gender | "">("");
  const [fatherInput, setFatherInput] = useState("");
  const [otherParentId, setOtherParentId] = useState("");
  const [candidates, setCandidates] = useState<DuplicateCandidateView[]>([]);
  const [choice, setChoice] = useState<DuplicateChoice>({ kind: "none" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const photoRef = useRef<File | null>(null);
  const submitting = useRef(false);

  // Anchor spouses and father name drive the child select and the father-name question.
  useEffect(() => {
    const ctl = new AbortController();
    fetch(`/api/persons/${encodeURIComponent(anchor.id)}`, { signal: ctl.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error((body && body.error) || "Gagal memuat data");
        const d = body as AnchorDetail;
        setDetail(d);
        if (kind === "child") {
          const rule = childParentRule(anchor.gender, d.spouses.map((s) => s.person));
          setOtherParentId(rule.defaultId);
        }
      })
      .catch((e: unknown) => {
        if (!ctl.signal.aborted) setLoadError(e instanceof Error ? e.message : "Gagal memuat data");
      });
    return () => ctl.abort();
  }, [anchor.id, anchor.gender, kind]);

  const fixedGender = fixedGenderFor(kind, anchor.gender);
  const effectiveGender: Gender | "" = fixedGender ?? gender;
  const spouses = useMemo(() => detail?.spouses.map((s) => s.person) ?? [], [detail]);
  const rule = childParentRule(anchor.gender, spouses);
  const otherParent = spouses.find((s) => s.id === otherParentId) ?? null;
  const fixedFather = fixedFatherName(kind, {
    anchorName: anchor.name,
    anchorGender: anchor.gender,
    anchorFatherName: detail?.father?.fullName ?? null,
    otherParentName: otherParent?.fullName ?? null,
    otherParentGender: otherParent?.gender ?? null,
  });
  const fatherName = fixedFather ?? (fatherInput.trim() || null);

  // Debounced duplicate check while typing.
  useEffect(() => {
    if (savedId) return;
    if (!shouldCheckDuplicates(fullName)) {
      setCandidates([]);
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(duplicatesUrl(fullName, fatherName, effectiveGender), { signal: ctl.signal })
        .then(async (res) => (res.ok ? ((await res.json()) as DuplicateCandidateView[]) : []))
        .then((list) => {
          if (!ctl.signal.aborted && Array.isArray(list)) setCandidates(list);
        })
        .catch(() => undefined);
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [fullName, fatherName, effectiveGender, savedId]);

  const blocking = blockingCandidates(candidates);
  const askFather = blocking.length > 0 && !fixedFather;
  const blocked = submitBlocked(candidates, choice);
  const missingOtherParent = kind === "child" && rule.show && rule.required && !otherParentId;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // Never post twice: once the person is saved, only the photo can be retried.
    if (submitting.current || savedId) return;
    if (blocked) {
      setError("Pilih salah satu: hubungkan dengan orang yang sudah ada, atau tandai sebagai orang baru.");
      return;
    }
    if (missingOtherParent) {
      setError(`Pilih ${rule.label.toLowerCase()} untuk anak ini.`);
      return;
    }
    submitting.current = true;
    setError(null);
    setBusy(true);
    try {
      const f = new FormData(e.currentTarget);
      const file = f.get("photo");
      photoRef.current = file instanceof File && file.size > 0 ? file : null;
      const text = (k: string) => (typeof f.get(k) === "string" ? (f.get(k) as string) : "");
      const payload = buildRelationPayload({
        kind,
        anchorGender: anchor.gender,
        fields: { fullName, gender, birthDate: text("birthDate"), deathDate: text("deathDate"), phone: text("phone"), notes: text("notes"), email: canSetEmail ? text("email") : "" },
        otherParentId: otherParentId || null,
        fatherName,
        choice,
      });
      const res = await fetch(`/api/persons/${encodeURIComponent(anchor.id)}/relations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const view = mapRelationError(res.status, await res.json().catch(() => null));
        if (view.type === "duplicates") {
          setCandidates(view.candidates);
          setChoice({ kind: "none" });
          setError(null);
        } else {
          setError(view.message);
        }
        return;
      }
      const result = (await res.json().catch(() => null)) as { id?: string } | null;
      const newId = result?.id ?? (choice.kind === "link" ? choice.personId : null);
      if (newId) setSavedId(newId);
      const file1 = photoRef.current;
      if (newId && file1 && choice.kind !== "link") {
        const failure = await uploadPhoto(newId, file1);
        if (failure) {
          setPhotoError(failure);
          router.refresh();
          return;
        }
      }
      router.refresh();
      back();
    } catch {
      // The request may have reached the server; ask the user to check the chart before retrying.
      setError("Koneksi terputus. Muat ulang bagan untuk memeriksa apakah data sudah tersimpan.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function retryPhoto() {
    if (!savedId || !photoRef.current) return;
    setRetrying(true);
    const failure = await uploadPhoto(savedId, photoRef.current);
    setRetrying(false);
    if (failure) {
      setPhotoError(failure);
      return;
    }
    setPhotoError(null);
    router.refresh();
    back();
  }

  if (savedId && photoError) {
    return (
      <div className="stack" style={{ gap: "0.75rem" }} aria-live="polite">
        <Alert tone="warning">Orang tersimpan, tetapi foto gagal diunggah: {photoError}</Alert>
        <div className="button-row">
          <Button type="button" onClick={retryPhoto} pending={retrying}>Coba unggah foto lagi</Button>
          <Button type="button" variant="secondary" onClick={close}>Selesai</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="form-grid add-relation-form">
      <p className="popup-hint" style={{ margin: 0 }}>
        Tambah {label} untuk <strong>{anchor.name}</strong>
      </p>
      {loadError && <Alert tone="error">{loadError}</Alert>}

      <div className="field">
        <label className="field-label" htmlFor={id("fullName")}>Nama lengkap</label>
        <input
          id={id("fullName")}
          className="input"
          required
          autoComplete="off"
          value={fullName}
          disabled={choice.kind === "link"}
          onChange={(e) => { setFullName(e.target.value); setChoice({ kind: "none" }); }}
        />
      </div>

      {!fixedGender && (
        <div className="field">
          <label className="field-label" htmlFor={id("gender")}>Jenis kelamin</label>
          <select id={id("gender")} className="input" required value={gender} onChange={(e) => setGender(e.target.value as Gender | "")}>
            <option value="" disabled>Pilih</option>
            <option value="L">Laki-laki</option>
            <option value="P">Perempuan</option>
          </select>
        </div>
      )}

      {kind === "child" && rule.show && (
        <div className="field">
          <label className="field-label" htmlFor={id("other")}>{rule.label}</label>
          <select id={id("other")} className="input" required={rule.required} value={otherParentId} onChange={(e) => setOtherParentId(e.target.value)}>
            <option value="">{rule.required ? "Pilih" : "Tidak diketahui"}</option>
            {spouses.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}
          </select>
        </div>
      )}

      {blocking.length > 0 && (
        <section className="duplicate-box" aria-live="polite" aria-label="Nama sudah ada">
          <Alert tone="warning">Sudah ada orang bernama {fullName.trim()}. {askFather ? "Siapa nama ayahnya?" : "Pastikan ini orang yang berbeda."}</Alert>
          {askFather && (
            <div className="field">
              <label className="field-label" htmlFor={id("father")}>Nama ayah</label>
              <input id={id("father")} className="input" autoComplete="off" value={fatherInput} onChange={(e) => { setFatherInput(e.target.value); setChoice({ kind: "none" }); }} />
            </div>
          )}
          {fixedFather && <p className="field-hint">Nama ayah yang dipakai untuk pemeriksaan: {fixedFather}</p>}
          <ul className="popup-rel-list" style={{ listStyle: "none", padding: 0 }}>
            {candidates.map((c) => (
              <li key={c.id} className="relation-card" style={{ outline: choice.kind === "link" && choice.personId === c.id ? "2px solid var(--primary, #2563eb)" : undefined }}>
                <Avatar id={c.id} name={c.fullName} photo={c.photo} />
                <span>
                  <span className="person-name">{c.fullName}</span>
                  <span className="relation-label">
                    {c.nasab}{c.birthYear ? `, lahir ${c.birthYear}` : ""}
                    {c.match === "match" ? " (nama ayah cocok)" : c.match === "different" ? " (ayah berbeda)" : ""}
                  </span>
                  <StatusBadge status={c.status} />
                  {c.match !== "different" && !c.canLink && (
                    <span className="field-hint">Untuk menautkan orang ini, minta admin atau pembuatnya.</span>
                  )}
                </span>
                {c.match !== "different" && c.canLink && (
                  <Button type="button" variant="secondary" onClick={() => { setChoice({ kind: "link", personId: c.id }); setError(null); }}>
                    Ini orangnya, hubungkan
                  </Button>
                )}
              </li>
            ))}
          </ul>
          <div className="button-row">
            <Button type="button" variant={choice.kind === "new" ? "primary" : "secondary"} onClick={() => { setChoice({ kind: "new" }); setError(null); }}>
              Bukan, ini orang baru
            </Button>
          </div>
          {choice.kind === "link" && <Alert tone="info">Akan dihubungkan dengan orang yang sudah ada. Data baru tidak dibuat.</Alert>}
          {choice.kind === "new" && <Alert tone="info">Akan dibuat sebagai orang baru.</Alert>}
        </section>
      )}

      {choice.kind !== "link" && (
        <>
          <div className="form-cols">
            <div className="field">
              <label className="field-label" htmlFor={id("birthDate")}>Tanggal lahir</label>
              <input id={id("birthDate")} name="birthDate" type="date" className="input" />
            </div>
            <div className="field">
              <label className="field-label" htmlFor={id("deathDate")}>Tanggal wafat</label>
              <input id={id("deathDate")} name="deathDate" type="date" className="input" />
            </div>
          </div>
          {canSetEmail && (
            <div className="field">
              <label className="field-label" htmlFor={id("email")}>Email (opsional)</label>
              <input id={id("email")} name="email" type="email" className="input" autoComplete="off" aria-describedby={id("email-hint")} />
              <p className="field-hint" id={id("email-hint")}>Pemilik akan menerima email untuk mengatur kata sandi.</p>
            </div>
          )}
          <PhotoField name={fullName} />
        </>
      )}

      <div aria-live="polite" className="stack" style={{ gap: "0.5rem" }}>
        {error && <Alert tone="error">{error}</Alert>}
      </div>
      <div className="form-actions button-row">
        <Button type="submit" pending={busy} disabled={blocked || busy || !!savedId}>
          {busy ? "Menyimpan..." : choice.kind === "link" ? `Hubungkan ${label}` : `Simpan ${label}`}
        </Button>
        <Button type="button" variant="secondary" onClick={back}>Kembali</Button>
      </div>
    </form>
  );
}
