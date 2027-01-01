# Web pages at http://127.0.0.1:8000, each with a link to the next one. The
# last keeps the mouse's side buttons for itself, and its title counts them.
{ lib, pkgs, ... }:
let
  page = title: body: ''
    <!doctype html><meta charset="utf-8"><title>${title}</title>
    <body style="font: 48px sans-serif">${body}</body>
  '';
  files = pkgs.linkFarm "pages" (
    lib.mapAttrsToList
      (name: text: {
        name = "${name}.html";
        path = pkgs.writeText "${name}.html" text;
      })
      {
        first = page "First" ''<a href="second.html">To the second</a>'';
        second = page "Second" ''<a href="keeps.html">To the last</a>'';
        keeps = page "Keeps 0" ''
          <p>A page that uses the buttons
          <script>
            let pressed = 0;
            addEventListener("mouseup", (event) => {
              if (event.button < 3) return;
              event.preventDefault();
              pressed += 1;
              document.title = "Keeps " + pressed;
            });
          </script>
        '';
      }
  );
in
{
  systemd.services.pages = {
    wantedBy = [ "multi-user.target" ];
    serviceConfig.ExecStart = "${lib.getExe pkgs.python3} -m http.server 8000 --bind 127.0.0.1 --directory ${files}";
  };
}
