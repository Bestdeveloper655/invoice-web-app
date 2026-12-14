import { Suspense } from "react";

import { Editor } from "@/components/Editor";

export default function Home() {
  return (
    <Suspense>
      <Editor />
    </Suspense>
  );
}
