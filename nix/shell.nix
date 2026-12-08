{
  bun,
  mkShell,
  tasks,
}:
mkShell {
  packages = [
    bun
    tasks
  ];
}
