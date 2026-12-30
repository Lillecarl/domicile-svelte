let
  compat = import ./nix/compat.nix;
in
{
  inputs ? compat.inputs,
  system ? builtins.currentSystem,
  # Empty config and overlays: without them nixpkgs reads
  # ~/.config/nixpkgs, and the build depends on whose machine runs it.
  pkgs ? import inputs.nixpkgs {
    inherit system;
    config = { };
    overlays = [ ];
  },
}:
let
  workspace = pkgs.callPackage ./nix/workspace.nix { root = ./.; };
  bundle = target: pkgs.callPackage ./nix/bundle.nix { inherit workspace target; };
  desktop = bundle "desktop";
  mobile = bundle "mobile";
  tasks = pkgs.callPackage ./nix/tasks.nix { };
in
{
  inherit
    workspace
    desktop
    mobile
    tasks
    ;
  default = pkgs.symlinkJoin {
    name = "domicile-svelte";
    paths = [
      desktop
      mobile
    ];
  };
  shell = pkgs.callPackage ./nix/shell.nix { };
  # callPackages, not callPackage: the latter adds `override` to the set,
  # and `nix flake check` rejects a check that is not a derivation.
  checks = pkgs.callPackages ./nix/checks.nix { inherit workspace desktop mobile; };
  vmTests = import ./nix/vm-tests.nix {
    inherit
      pkgs
      inputs
      desktop
      mobile
      ;
  };
  formatter = tasks.fmt;
}
