import { Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";

export default function ConfirmDialog({ title, lines, action, onConfirm, onCancel }) {
  return (
    <Dialog open onClose={onCancel} aria-labelledby="confirm-title">
      <DialogTitle id="confirm-title">{title}</DialogTitle>
      <DialogContent>
        {lines.map((line) => <Typography key={line} sx={{ mb: 1 }}>{line}</Typography>)}
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel} autoFocus>Cancel</Button>
        <Button onClick={onConfirm} color="error">{action}</Button>
      </DialogActions>
    </Dialog>
  );
}
