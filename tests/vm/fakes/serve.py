"""``python serve.py --template FAKE``: python-dbusmock, quiet as a real service.

dbusmock signals ``MethodCalled`` for every call it gets. The shell reads a
service again after each of its signals, so it would read without end.
"""

import runpy

from dbusmock import mockobject

mockobject.DBusMockObject.MethodCalled = lambda *_: None
runpy.run_module("dbusmock", run_name="__main__")
