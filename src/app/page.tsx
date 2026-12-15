"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Splash } from "@/components/Shell";
import { useStore } from "@/lib/store";

export default function Index() {
  const { status } = useStore();
  const router = useRouter();
  useEffect(() => {
    if (status === "ready") router.replace("/home");
    else if (status === "signed-out") router.replace("/login");
    else if (status === "needs-couple") router.replace("/onboarding");
  }, [status, router]);
  return <Splash />;
}
