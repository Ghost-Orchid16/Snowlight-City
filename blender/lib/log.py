"""Build log for the Blender asset pipeline.

Every line goes to the console and to blender/build_log.txt. The laptop commits that file so the
cloud session (which cannot run Blender) can see exactly what happened. Paths are written relative
to the repository and home folders are masked, so no personal folder names end up in git.
"""

import os
import traceback


class BuildLog:
    def __init__(self, path, repo_root):
        self.path = path
        self.repo_root = os.path.abspath(repo_root)
        self.home = os.path.abspath(os.path.expanduser("~"))
        self.lines = []
        self.warnings = 0
        self.errors = 0

    # -- paths -----------------------------------------------------------------------------

    def rel(self, path):
        """Repository-relative path with forward slashes."""
        try:
            return os.path.relpath(os.path.abspath(path), self.repo_root).replace(os.sep, "/")
        except ValueError:  # another drive on Windows
            return os.path.basename(path)

    def scrub(self, text):
        """Mask the repository and home folders in free text (tracebacks)."""
        for folder, label in ((self.repo_root, "<repo>"), (self.home, "~")):
            if folder and len(folder) > 3:
                text = text.replace(folder, label)
                text = text.replace(folder.replace("\\", "/"), label)
        return text

    # -- writing -----------------------------------------------------------------------------

    def _emit(self, level, message):
        message = self.scrub(str(message))
        line = "[%s] %s" % (level, message) if level else message
        self.lines.append(line)
        print(line, flush=True)

    def info(self, message):
        self._emit("info", message)

    def warn(self, message):
        self.warnings += 1
        self._emit("WARN", message)

    def error(self, message):
        self.errors += 1
        self._emit("ERROR", message)

    def section(self, title):
        self._emit("", "")
        self._emit("", "== %s ==" % title)

    def exception(self, context):
        """Log the exception being handled, with its traceback."""
        self.errors += 1
        self._emit("ERROR", "%s:" % context)
        for line in traceback.format_exc().rstrip().splitlines():
            self._emit("", "    " + line)

    def flush(self):
        folder = os.path.dirname(self.path)
        if folder:
            os.makedirs(folder, exist_ok=True)
        with open(self.path, "w", encoding="utf-8", newline="\n") as handle:
            handle.write("\n".join(self.lines) + "\n")
