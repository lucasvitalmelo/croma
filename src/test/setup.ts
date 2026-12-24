// Roda antes de cada arquivo de teste.
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Desmonta o que cada teste renderizou, para um teste não enxergar a tela do anterior.
afterEach(cleanup);

// Eventos de teste não têm um ponteiro de verdade para capturar.
Element.prototype.setPointerCapture = () => {};
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true;
};
