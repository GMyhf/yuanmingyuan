"""Pure scheduling estimate; never changes ownership or queues."""
import heapq

def completion_seconds(workers,pending_count):
    """workers: (seconds until free, seconds per frame); includes current work."""
    if not workers:return None
    heap=[(max(0.,float(delay))+float(speed),i,float(speed)) for i,(delay,speed) in enumerate(workers) if speed>0]
    if not heap:return None
    heapq.heapify(heap);finish=max(max(0.,float(delay)) for delay,speed in workers if speed>0)
    for _ in range(pending_count):
        at,i,speed=heapq.heappop(heap);finish=max(finish,at);heapq.heappush(heap,(at+speed,i,speed))
    return finish
