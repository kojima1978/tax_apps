import { useCallback, useEffect, useRef, useState } from 'react';
import type { EditableDocumentList, Trash } from '@/constants';

type Snapshot = { list: EditableDocumentList; trash: Trash };

export function useListUndo(scope: string, list: EditableDocumentList, trash: Trash, setList: React.Dispatch<React.SetStateAction<EditableDocumentList>>, setTrash: React.Dispatch<React.SetStateAction<Trash>>) {
  const past = useRef<Snapshot[]>([]);
  const previous = useRef({ scope, list, trash });
  const restoring = useRef(false);
  const [count, setCount] = useState(0);

  useEffect(() => {
    const old = previous.current;
    previous.current = { scope, list, trash };
    if (old.scope !== scope) {
      past.current = [];
      restoring.current = false;
    } else if (restoring.current) {
      restoring.current = false;
    } else if (old.list !== list || old.trash !== trash) {
      past.current = [...past.current, { list: old.list, trash: old.trash }].slice(-30);
    }
    setCount(past.current.length);
  }, [scope, list, trash]);

  const undo = useCallback(() => {
    const snapshot = past.current.pop();
    if (!snapshot) return;
    restoring.current = true;
    setList(snapshot.list);
    setTrash(snapshot.trash);
    setCount(past.current.length);
  }, [setList, setTrash]);

  return { canUndo: count > 0, undo };
}
