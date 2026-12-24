import { useEffect, useRef, type JSX } from "react";
import { update, useStore } from "../lib/store";

function ConfirmDialog(): JSX.Element | null {
  const { question } = useStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!question) return;
    dialog.current?.showModal();
    // Um Enter sem querer cancela, em vez de excluir.
    cancel.current?.focus();
  }, [question]);
  if (!question) return null;

  const close = () => update({ question: null });
  return (
    <dialog ref={dialog} aria-labelledby="dt" aria-describedby="dx" onClose={close}>
      <h2 id="dt">{question.title}</h2>
      <p id="dx">{question.text}</p>
      <div className="two">
        <button ref={cancel} onClick={close}>
          Cancelar
        </button>
        <button
          id="dy"
          onClick={() => {
            close();
            question.action();
          }}
        >
          {question.confirm}
        </button>
      </div>
    </dialog>
  );
}

export default ConfirmDialog;
