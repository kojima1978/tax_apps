import { useMemo, useCallback } from "react"
import type { ProgressStep } from "@/types/shared"
import {
    PointerSensor,
    KeyboardSensor,
    useSensor,
    useSensors,
    type DragEndEvent,
} from "@dnd-kit/core"
import { sortableKeyboardCoordinates, arrayMove } from "@dnd-kit/sortable"

interface UseProgressStepsOptions {
    steps: ProgressStep[]
    onChange: (steps: ProgressStep[]) => void
}

export function useProgressSteps({ steps, onChange }: UseProgressStepsOptions) {
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    )

    const stepIds = useMemo(() => steps.map((s) => s.id), [steps])

    const handleStepChange = useCallback((index: number, field: "date" | "memo", value: string) => {
        const updated = [...steps]
        updated[index] = {
            ...updated[index],
            ...(field === "date" ? { date: value || null } : { memo: value }),
        }
        onChange(updated)
    }, [steps, onChange])

    const handleDragEnd = useCallback((event: DragEndEvent) => {
        const { active, over } = event
        if (!over || active.id === over.id) return
        const oldIndex = steps.findIndex((s) => s.id === active.id)
        const newIndex = steps.findIndex((s) => s.id === over.id)
        onChange(arrayMove(steps, oldIndex, newIndex))
    }, [steps, onChange])

    return {
        sensors,
        stepIds,
        handleStepChange,
        handleDragEnd,
    }
}
