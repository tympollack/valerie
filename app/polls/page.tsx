import { redirect } from "next/navigation";

export default function PollsRedirectPage() {
  redirect("/my-ballots");
}
