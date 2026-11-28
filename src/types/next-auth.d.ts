import "next-auth";

declare module "next-auth" {
  interface Session {
    userId: string;
    personId: string;
    role: "superadmin" | "family_admin" | "member";
  }
}
