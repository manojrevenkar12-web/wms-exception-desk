import type { Routes } from "@angular/router";

export const routes: Routes = [
  { path: "", loadComponent: () => import("./features/control-tower/control-tower.page").then((m) => m.ControlTowerPage), title: "Control tower · WMS exception desk" },
  { path: "results", loadComponent: () => import("./features/results/results.page").then((m) => m.ResultsPage), title: "Results · WMS exception desk" },
  { path: "**", redirectTo: "" },
];
