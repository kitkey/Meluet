from pathlib import Path
import sys,tempfile,unittest
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import server

class CommitReceipt(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory(dir=Path(__file__).parent);self.addCleanup(self.tmp.cleanup)
  self.store=server.Store(Path(self.tmp.name)/'state.json')
 def rename(self,actor,opId,title):
  return dict(actor=actor,opId=opId,type='rename',title=title,revision=self.store.state['revision'])
 def test_fresh_commit_true_and_later_duplicate_false_with_foreign_snapshot(self):
  cmd=self.rename('canonical_editor','one','Own');own=self.store.apply(cmd)
  self.assertEqual(own['operation'],dict(actor='canonical_editor',opId='one',applied=True))
  self.store.apply(self.rename('foreign','two','Foreign'))
  replay=self.store.apply(cmd)
  self.assertFalse(replay['operation']['applied']);self.assertEqual(replay['state']['title'],'Foreign')
 def test_pending_publication_retry_is_not_fresh_commit(self):
  cmd=self.rename('own','pending','Own');real=server.atomic_write
  def fail_main(path,data):
   if path==self.store.path:raise OSError('Synthetic main publication failure')
   return real(path,data)
  with patch.object(server,'atomic_write',side_effect=fail_main):
   with self.assertRaises(server.PendingWrite):self.store.apply(cmd)
  replay=self.store.apply(cmd)
  self.assertFalse(replay['operation']['applied'])
  self.assertEqual(replay['state']['revision'],cmd['revision']+1)

if __name__=='__main__':unittest.main(verbosity=2)
