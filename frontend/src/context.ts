import { createContext, useContext } from "react";
import type { Task, Workspace } from "./types";
export type AppContext = {
  data: Workspace;
  refresh: () => Promise<void>;
  notify: (message: string) => void;
  editTask: (task?: Task, projectId?: string) => void;
  ask: (prompt?: string) => void;
  writable: boolean;
};
export const WorkspaceContext = createContext<AppContext>(null!);
export const useWorkspace = () => useContext(WorkspaceContext);
