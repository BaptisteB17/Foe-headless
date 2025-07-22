export const tracker = {
  requestOffset : 0,
  lastRequestId : 0,
  sentRequestIds: new Set(),

  next() {
    this.requestOffset += 1;
    this.lastRequestId += 1;
    this.sentRequestIds.add(this.lastRequestId);
    return this.lastRequestId;
  }
};
