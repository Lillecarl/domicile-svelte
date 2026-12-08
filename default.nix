# `pynix shell --file . --attr tasks.all` puts every task on PATH as
# ds-<task>; `pynix run --file . --attr tasks.format` runs one.
{
  pkgs ? import <nixpkgs> {
    config = { };
    overlays = [ ];
  },
}:
let
  tasks = pkgs.callPackage ./nix/tasks.nix { };
in
{
  inherit tasks;
  shell = pkgs.callPackage ./nix/shell.nix { tasks = tasks.all; };
}
