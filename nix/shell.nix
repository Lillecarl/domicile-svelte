{
  bun,
  mkShell,
  nixfmt,
}:
mkShell {
  packages = [
    bun
    nixfmt
  ];
}
