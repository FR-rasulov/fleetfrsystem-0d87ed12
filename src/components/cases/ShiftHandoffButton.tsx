import { useState } from "react";
import { FileCheck2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShiftHandoffDialog } from "@/components/cases/ShiftHandoffDialog";

/** Reusable entry point used from Dashboard and Cases. */
export function ShiftHandoffButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} className="h-9 shrink-0 whitespace-nowrap">
        <FileCheck2 className="mr-1.5 h-4 w-4" /> Shift Handoff
      </Button>
      <ShiftHandoffDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
