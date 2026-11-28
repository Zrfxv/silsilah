import { auth, signOut } from "@/auth";

export default async function Home() {
  const session = await auth();
  return (
    <main style={{ maxWidth: 640, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>Silsilah</h1>
      <p>Masuk sebagai {session?.user?.email} ({session?.role})</p>
      <p><a href="/orang">Daftar orang</a> | <a href="/verifikasi">Verifikasi</a>
        {session?.personId && <> | <a href={`/bagan/${session.personId}`}>Bagan keluarga saya</a></>}
        {session?.role === "family_admin" && <> | <a href="/keluarga">Keluarga saya</a></>}
        {session?.role === "superadmin" && <> | <a href="/admin">Administrasi</a></>}
      </p>
      <form
        action={async () => {
          "use server";
          await signOut({ redirectTo: "/login" });
        }}
      >
        <button type="submit">Keluar</button>
      </form>
    </main>
  );
}
