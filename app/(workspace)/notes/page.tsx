import type { Metadata } from "next";
import NotesWorkspace from "@/app/components/notes-workspace";

export const metadata: Metadata = { title: "Notes | yinxwrld" };

export default function NotesPage() {
  return <NotesWorkspace />;
}
