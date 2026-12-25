/**
 * Barrel for the editor shared helpers, split by concern:
 *   - options       — the static <Select> option tables
 *   - widgets       — identity/state hooks and editor layout shells
 *   - fieldEditors  — reusable value/onChange row editors (availability, yields, …)
 *   - columns       — advanced/extra database-column editing
 *   - ListField, ChildRowsEditor, InheritedRows — the one list field, the rows it adds, and what a new item keeps
 *   - PrereqOrList — a promotion's "Needs one of these first" list (promotion editor and tweak)
 * Editors import from `./shared` unchanged; this re-exports the split modules.
 */
export * from './options';
export * from './widgets';
export * from './fieldEditors';
export * from './columns';
export * from './ChildRowsEditor';
export * from './InheritedRows';
export * from './PrereqOrList';
export * from './ListField';
export * from './MakeNew';
