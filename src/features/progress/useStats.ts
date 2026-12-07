import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState } from "react";

import { getScheduler, type Scheduler } from "@/study/fsrs";

import { loadOverview, loadSubjectStats } from "./stats";

/** Loads the FSRS scheduler once (async), so live queries can use it synchronously. */
export function useScheduler(): Scheduler | null {
  const [s, setS] = useState<Scheduler | null>(null);
  useEffect(() => {
    let live = true;
    void getScheduler().then((x) => live && setS(() => x));
    return () => {
      live = false;
    };
  }, []);
  return s;
}

export function useSubjectStats(subjectId: string | undefined) {
  const scheduler = useScheduler();
  return useLiveQuery(async () => (subjectId && scheduler ? loadSubjectStats(subjectId, scheduler) : undefined), [subjectId, scheduler]);
}

export function useOverview() {
  const scheduler = useScheduler();
  return useLiveQuery(async () => (scheduler ? loadOverview(scheduler) : undefined), [scheduler]);
}
