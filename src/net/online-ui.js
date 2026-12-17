// Interfaz online (se completa con el cliente de red).
export class OnlineUI {
  constructor(api) {
    this.api = api;
  }
  open(menu) {
    menu.main();
  }
}
