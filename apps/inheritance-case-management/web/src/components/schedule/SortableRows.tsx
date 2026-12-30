import { useId, type ReactNode } from "react"
import {
    closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors,
    type Announcements, type CollisionDetection, type DragEndEvent, type UniqueIdentifier,
} from "@dnd-kit/core"
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { GripVertical } from "lucide-react"

/** 並べ替えられる行。group が違う行どうしは入れ替えない（標準工程と「必要に応じて」） */
export interface SortableItem {
    id: string
    name: string
    group?: string
}

/** 同じまとまりの行だけを行き先にする */
const withinGroup: CollisionDetection = args => closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter(({ data }) => data.current?.group === args.active.data.current?.group),
})

interface SortableRowsProps {
    /** 画面に並んでいる順 */
    items: readonly SortableItem[]
    /** id の行を、overId の行の位置へ動かす */
    onMove: (id: string, overId: string) => void
    children: ReactNode
}

/** 行のつまみを引いて並べ替える範囲。読み上げ用の要素が入るので、ol の外側に置く */
export function SortableRows({ items, onMove, children }: SortableRowsProps) {
    const contextId = useId()
    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
    )
    const nameOf = (id: UniqueIdentifier) => items.find(item => item.id === id)?.name ?? ""
    const announcements: Announcements = {
        onDragStart: ({ active }) => `${nameOf(active.id)}をつかみました。`,
        onDragOver: ({ active, over }) => over ? `${nameOf(active.id)}は${nameOf(over.id)}の位置にあります。` : undefined,
        onDragEnd: ({ active }) => `${nameOf(active.id)}を置きました。`,
        onDragCancel: ({ active }) => `${nameOf(active.id)}の並べ替えをやめました。`,
    }
    const handleDragEnd = ({ active, over }: DragEndEvent) => {
        if (over && over.id !== active.id) onMove(String(active.id), String(over.id))
    }
    return (
        <DndContext id={contextId} sensors={sensors} collisionDetection={withinGroup} onDragEnd={handleDragEnd}
            accessibility={{ announcements, screenReaderInstructions: { draggable: "スペースキーでつかみ、上下の矢印キーで動かし、もう一度スペースキーで置きます。Escキーでやめます。" } }}>
            <SortableContext items={items.map(item => item.id)} strategy={verticalListSortingStrategy}>{children}</SortableContext>
        </DndContext>
    )
}

interface SortableRowProps {
    item: SortableItem
    /** 開いている行や1件だけのときは動かさない。左端がずれないよう、つまみの場所は空けておく */
    disabled: boolean
    /** つまみを受け取って行を描く */
    children: (handle: ReactNode) => ReactNode
}

export function SortableRow({ item, disabled, children }: SortableRowProps) {
    const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
        id: item.id, data: { group: item.group }, disabled: { draggable: disabled },
    })
    const handle = (
        <button ref={setActivatorNodeRef} type="button" {...attributes} {...listeners} disabled={disabled} aria-label={`${item.name}を並べ替える`} title="ドラッグして並べ替え"
            className={`flex w-9 shrink-0 cursor-grab touch-none items-center justify-center text-slate-500 hover:text-slate-900 focus-visible:!outline-offset-[-2px] active:cursor-grabbing ${disabled ? "invisible" : ""}`}>
            <GripVertical className="h-4 w-4" />
        </button>
    )
    return (
        // 上下にだけ動かす
        <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform && { ...transform, x: 0 }), transition }}
            className={isDragging ? "relative z-10 bg-white shadow-lg" : undefined}>
            {children(handle)}
        </li>
    )
}
