"use client";

/**
 * FrankenStack: the Idea Workbench and five organs stitched onto one shared
 * blueprint. The active organ is mirrored in the URL hash (#design, #security, …)
 * so refreshes keep your place and links can open a specific organ.
 */
import { useCallback, useEffect, useState } from "react";
import { Shell, NAV, type OrganKey } from "@/components/Shell";
import { IdeaWorkbench } from "@/components/IdeaWorkbench";
import { DesignStudio } from "@/components/DesignStudio";
import { ApiArchitect } from "@/components/ApiArchitect";
import { DatabaseTimeTravel } from "@/components/DatabaseTimeTravel";
import { SecurityImmune } from "@/components/SecurityImmune";
import { DevOpsFinOps } from "@/components/DevOpsFinOps";
import { AppAnalyzer } from "@/components/AppAnalyzer";

function organFromHash(hash: string): OrganKey | null {
  const key = hash.replace(/^#/, "");
  return NAV.some((n) => n.key === key) ? (key as OrganKey) : null;
}

export default function Home() {
  const [active, setActive] = useState<OrganKey>("workbench");

  useEffect(() => {
    const sync = () => {
      const fromHash = organFromHash(window.location.hash);
      if (fromHash) setActive(fromHash);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);

  const navigate = useCallback((key: OrganKey) => {
    setActive(key);
    if (window.location.hash !== `#${key}`) window.history.replaceState(null, "", key === "workbench" ? window.location.pathname : `#${key}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  return (
    <Shell active={active} onNavigate={navigate}>
      {active === "workbench" && <IdeaWorkbench onNavigate={navigate} />}
      {active === "design" && <DesignStudio />}
      {active === "api" && <ApiArchitect onNavigate={navigate} />}
      {active === "database" && <DatabaseTimeTravel />}
      {active === "security" && <SecurityImmune />}
      {active === "devops" && <DevOpsFinOps onNavigate={navigate} />}
      {active === "analyze" && <AppAnalyzer onOpenOrgans={() => navigate("workbench")} />}
    </Shell>
  );
}
