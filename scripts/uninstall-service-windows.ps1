param([string]$TaskName = "Llama Farm Companion Service")
Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
