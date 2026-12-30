{
  description = "domicile-svelte: Svelte shells for Domicile";

  inputs = {
    nixpkgs.url = "https://channels.nixos.org/nixpkgs-unstable/nixexprs.tar.xz";
    # Read by nix/compat.nix, so default.nix uses this same lock.
    flake-compatish.url = "github:lillecarl/flake-compatish";
    # Only for vmTests: Domicile as the desks run it, and vivarium, the VM test
    # runner in nixidae. Source trees, so neither brings inputs of its own.
    # Domicile's revision is that of .fork-sdk/sdk.tgz, or a later one.
    domicile = {
      url = "github:Lillecarl/domicile/octopus";
      flake = false;
    };
    nixidae = {
      url = "github:nixidae/nixidae";
      flake = false;
    };
  };

  # A wrapper: every output is an attribute of default.nix.
  outputs =
    inputs:
    let
      inherit (inputs.nixpkgs) lib;
      systems = [
        "x86_64-linux"
        "aarch64-linux"
      ];
      # Not legacyPackages: flake-compatish evaluates these outputs impurely,
      # and legacyPackages then reads ~/.config/nixpkgs.
      perSystem = lib.genAttrs systems (system: import ./default.nix { inherit inputs system; });
      forAllSystems = f: lib.mapAttrs (_: f) perSystem;
    in
    {
      packages = forAllSystems (p: {
        inherit (p) default desktop mobile;
      });
      devShells = forAllSystems (p: {
        default = p.shell;
      });
      checks = forAllSystems (p: p.checks);
      formatter = forAllSystems (p: p.formatter);
    };
}
